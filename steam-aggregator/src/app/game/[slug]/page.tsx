import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { getRegion } from "@/lib/region";
import { fetchSteamRegionalPrice } from "@/lib/scraping/steam";
import { getRubRates, formatRegionalPrice, type Rates, type Currency } from "@/lib/currency";
import { getStoreCatalog, isStoreLive } from "@/lib/stores";
import Link from "next/link";
import { Metadata } from "next";

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const game = await prisma.game.findUnique({
    where: { slug: params.slug },
  });
  if (!game) return { title: "Game Not Found" };
  return {
    title: `${game.title} - Best Price RU`,
    description: `Compare prices for ${game.title} across official Steam and third-party stores.`,
  };
}

type OfferWithStore = {
  id: string;
  title: string | null;
  url: string;
  currentPrice: number;
  region: string;
  type: string;
  store: { name: string };
};

const SECTIONS: { type: string; label: string; blurb: string }[] = [
  { type: "KEY", label: "Steam Keys", blurb: "Activate on your own Steam account." },
  { type: "GIFT", label: "Steam Gifts", blurb: "Sent as a Steam gift you accept." },
  { type: "ACCOUNT", label: "Accounts & Rentals", blurb: "Play on a shared/rented account — usually cheapest." },
];

function OfferSection({
  label,
  blurb,
  offers,
  currency,
  rates,
}: {
  label: string;
  blurb: string;
  offers: OfferWithStore[];
  currency: Currency;
  rates: Rates;
}) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-xl font-semibold tracking-tight">{label}</h3>
        <p className="text-sm text-muted-foreground">{blurb}</p>
      </div>
      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Store</TableHead>
              <TableHead>Listing</TableHead>
              <TableHead>Region</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {offers.length > 0 ? (
              offers.map((offer, i) => (
                <TableRow key={offer.id}>
                  <TableCell className="font-medium whitespace-nowrap">
                    {offer.store.name}
                    {i === 0 && <Badge className="ml-2 bg-green-600 hover:bg-green-600">Best</Badge>}
                  </TableCell>
                  <TableCell className="max-w-[320px] truncate text-muted-foreground" title={offer.title || undefined}>
                    {offer.title || "—"}
                  </TableCell>
                  <TableCell>{offer.region}</TableCell>
                  <TableCell className="text-right font-bold whitespace-nowrap">
                    {formatRegionalPrice(offer.currentPrice, currency, rates)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="sm">
                      <a href={offer.url} target="_blank" rel="noreferrer">
                        Buy <ExternalLink className="w-3 h-3" />
                      </a>
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5} className="h-16 text-center text-muted-foreground">
                  No {label.toLowerCase()} found for this game yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default async function GamePage({ params }: { params: { slug: string } }) {
  const slug = params.slug;

  const game = await prisma.game.findUnique({
    where: { slug },
    include: {
      offers: {
        include: { store: true },
        orderBy: { currentPrice: "asc" },
      },
    },
  });

  if (!game) {
    notFound();
  }

  const region = getRegion();
  const [steam, rates] = await Promise.all([
    fetchSteamRegionalPrice(game.steamAppId, region.steamCc),
    getRubRates(),
  ]);

  // Only show resellers configured for the visitor's region.
  const allowedStores = new Set(region.stores);
  const visibleOffers = game.offers.filter((o) => allowedStores.has(o.store.name)) as OfferWithStore[];
  const offersByType = (type: string) => visibleOffers.filter((o) => o.type === type);

  // Coverage: which of the region's configured stores are live vs pending a scraper.
  const catalogByName = new Map(getStoreCatalog().map((s) => [s.name, s]));
  const regionStores = region.stores
    .filter((name) => catalogByName.has(name))
    .map((name) => ({ name, live: isStoreLive(name) }));
  const liveCount = regionStores.filter((s) => s.live).length;

  return (
    <div className="space-y-8">
      <Button asChild variant="ghost" className="-ml-4">
        <Link href="/">
          <ArrowLeft className="w-4 h-4" /> Back to Search
        </Link>
      </Button>

      <div className="flex flex-col md:flex-row gap-8 items-start">
        <div className="w-full md:w-1/3 aspect-[16/9] bg-muted rounded-lg flex items-center justify-center text-muted-foreground border overflow-hidden">
          {game.headerImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={game.headerImage} alt={game.title} className="w-full h-full object-cover" />
          ) : (
            "No Image Available"
          )}
        </div>

        <div className="space-y-4 flex-1">
          <h1 className="text-4xl font-extrabold tracking-tight">{game.title}</h1>
          <div className="flex gap-2 flex-wrap">
            {steam.available ? (
              <Badge variant="default" className="bg-green-600">Available on Steam {region.code}</Badge>
            ) : (
              <Badge variant="destructive">Not sold on Steam {region.code}</Badge>
            )}
            <Badge variant="outline">App ID: {game.steamAppId}</Badge>
          </div>
          <p className="text-muted-foreground">
            {game.description || "No description provided."}
          </p>

          {steam.available && (
            <div className="flex items-center justify-between rounded-md border bg-muted/30 p-3">
              <div>
                <div className="font-medium">Official Steam Store ({region.flag} {region.code})</div>
                <div className="text-sm text-muted-foreground">
                  {steam.isFree ? "Free" : steam.formatted ?? "Price N/A"}
                </div>
              </div>
              <Button asChild variant="outline" size="sm">
                <a href={`https://store.steampowered.com/app/${game.steamAppId}`} target="_blank" rel="noreferrer">
                  View on Steam <ExternalLink className="w-3 h-3" />
                </a>
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-semibold tracking-tight">Best Deals & Price Comparison</h2>
          <span className="text-sm text-muted-foreground">
            Showing stores for {region.flag} {region.label}
          </span>
        </div>
        {region.stores.length === 0 ? (
          <div className="rounded-md border border-dashed p-8 text-center text-muted-foreground">
            No partner stores are configured for {region.flag} {region.label} yet.
            {" "}Switch region in the header to compare reseller prices.
          </div>
        ) : (
          SECTIONS.map((s) => (
            <OfferSection
              key={s.type}
              label={s.label}
              blurb={s.blurb}
              offers={offersByType(s.type)}
              currency={region.currency}
              rates={rates}
            />
          ))
        )}

        {regionStores.length > 0 && (
          <div className="rounded-md border bg-muted/20 p-4 space-y-2">
            <div className="text-sm font-medium">
              Price sources for {region.flag} {region.label}{" "}
              <span className="text-muted-foreground font-normal">
                — {liveCount} of {regionStores.length} live
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {regionStores.map((s) => (
                <Badge key={s.name} variant={s.live ? "default" : "outline"} className={s.live ? "bg-green-600 hover:bg-green-600" : "text-muted-foreground"}>
                  {s.name}
                  {!s.live && <span className="ml-1 opacity-70">· soon</span>}
                </Badge>
              ))}
            </div>
            {region.currency.code !== "RUB" && (
              <p className="text-xs text-muted-foreground">
                Reseller prices are converted from RUB to {region.currency.code} at current rates (≈ indicates an estimate).
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
