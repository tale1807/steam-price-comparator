import { SearchBar } from "./components/search-bar";
import { prisma } from "@/lib/db/prisma";
import { getRegion } from "@/lib/region";
import { getRubRates, formatPrice, convert } from "@/lib/currency";
import { fetchSteamRegionalPrice } from "@/lib/scraping/steam";
import { regionCovers, REGION_UNKNOWN } from "@/lib/scraping/relevance";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Steam Game Prices RU - Find the Best Deals",
  description:
    "Compare Steam keys, gifts and account rentals across Plati, Steambuy, Steampay and GGSel — plus the official Steam price for your region.",
};

export default async function Home() {
  const region = getRegion();
  const rates = await getRubRates();

  // Biggest savings against the official Steam price, from stores that serve the
  // visitor's region.
  //
  // Ranking by the seller's own `discountPercent` looked market-wide but wasn't:
  // Steambuy is the only store that reports an original price, so every other
  // store was structurally excluded. Steam's RU price is a basis every store can
  // be measured against, and since reseller prices are stored in RUB too the
  // saving is a ratio that holds whatever currency we display.
  //
  // Keys and gifts only: a rental is temporary access, so discounting it against
  // Steam's purchase price would compare two different things.
  const candidates = await prisma.offer.findMany({
    where: {
      isAvailable: true,
      type: { in: ['KEY', 'GIFT'] },
      store: { name: { in: region.stores } },
      game: { isAvailableInRu: true, steamPriceRu: { gt: 0 } },
    },
    include: { game: true, store: true },
  });

  // Compared on priceRub, the RUB-normalised column — stores don't share a
  // currency, so raw `currentPrice` isn't comparable between them.
  //
  // Skipping listings that state regions this visitor isn't in matters more
  // here than anywhere: a deal is ranked by how far it undercuts Steam, so a
  // key that's cheap because it's Kazakh-only would head the list precisely
  // because the visitor can't buy it.
  const bestByGame = new Map<string, (typeof candidates)[number]>();
  for (const offer of candidates) {
    if (!regionCovers(offer.region, region.code)) continue;
    const incumbent = bestByGame.get(offer.gameId);
    if (!incumbent || offer.priceRub < incumbent.priceRub) {
      bestByGame.set(offer.gameId, offer);
    }
  }

  // Shortlist on the stored RU price — it costs no network calls and every game
  // has one. It is only a shortlist: the visitor's storefront decides the number
  // we actually show, since `steamPriceRu` is the *Russian* price and quoting it
  // to a visitor in Kazakhstan or the US would be a claim about a store they
  // don't buy from.
  const shortlist = Array.from(bestByGame.values())
    .filter((o) => o.priceRub < o.game.steamPriceRu!)
    .sort((a, b) => a.priceRub / a.game.steamPriceRu! - b.priceRub / b.game.steamPriceRu!)
    .slice(0, 8);

  const priced = await Promise.all(
    shortlist.map(async (offer) => ({
      offer,
      steam: await fetchSteamRegionalPrice(offer.game.steamAppId, region.steamCc),
    }))
  );

  const hotDeals = priced
    .flatMap(({ offer, steam }) => {
      // Not sold on this storefront, or we can't convert — no honest comparison.
      if (!steam.available || steam.isFree || !steam.price) return [];
      const localPrice = convert(offer.currentPrice, offer.currency, region.currency.code, rates);
      if (localPrice == null) return [];
      const saving = Math.round((1 - localPrice / steam.price) * 100);
      if (saving <= 0) return [];
      return [{ offer, steam, saving }];
    })
    .sort((a, b) => b.saving - a.saving)
    .slice(0, 6);

  return (
    <div className="flex flex-col gap-12 mt-10">
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-extrabold tracking-tight lg:text-5xl">
          Find the Best Price for Steam Games
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          Search any Steam game and compare keys, gifts and account rentals across resellers in your region — plus the official Steam price.
        </p>
      </div>

      <SearchBar />

      {hotDeals.length > 0 && (
        <div className="space-y-6">
          <div className="border-b pb-2 space-y-1">
            <h2 className="text-2xl font-bold tracking-tight">🔥 Biggest Savings vs Steam</h2>
            <p className="text-sm text-muted-foreground">
              Cheapest key or gift for {region.flag} {region.label}, against the official Steam
              price.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 max-w-5xl mx-auto w-full">
            {hotDeals.map(({ offer, steam, saving }) => (
              <Link key={offer.id} href={`/game/${offer.game.slug}`}>
                <Card className="hover:border-primary/50 transition-colors cursor-pointer h-full flex flex-col overflow-hidden pt-0">
                  {offer.game.headerImage && (
                    <div className="aspect-[460/215] w-full overflow-hidden bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={offer.game.headerImage}
                        alt={offer.game.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg line-clamp-1">{offer.game.title}</CardTitle>
                    <div className="text-sm text-muted-foreground">
                      {offer.store.name}
                      {offer.region !== REGION_UNKNOWN && offer.region ? ` · ${offer.region === "GLOBAL" ? "Global" : offer.region.split(",").join(" · ")}` : ""}
                    </div>
                  </CardHeader>
                  <CardContent className="mt-auto pt-4 flex justify-between items-end">
                    <div>
                      <span className="text-2xl font-bold text-green-500">
                        {formatPrice(offer.currentPrice, offer.currency, region.currency, rates)}
                      </span>
                      <span className="text-sm line-through text-muted-foreground ml-2">
                        {steam.formatted}
                      </span>
                      <span className="block text-xs text-muted-foreground">on Steam</span>
                    </div>
                    <Badge variant="destructive" className="text-lg">
                      -{saving}%
                    </Badge>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
