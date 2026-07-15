import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, ExternalLink, Loader2 } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { getRegion, type Region } from "@/lib/region";
import { fetchSteamRegionalPrice } from "@/lib/scraping/steam";
import { getRubRates, formatPrice, type Rates, type Currency } from "@/lib/currency";
import { getPriceStats, type PriceStats } from "@/lib/price-history";
import { describeAge } from "@/lib/freshness";
import { Sparkline } from "@/app/components/sparkline";
import { getStoreCatalog, isStoreLive } from "@/lib/stores";
import { ensureEnriched, ensureFreshOffers } from "@/lib/games";
import { dlcNamesWithin } from "@/lib/dlc-catalog";
import { regionCovers, REGION_UNKNOWN } from "@/lib/scraping/relevance";
import Link from "next/link";
import { Metadata } from "next";
import type { Game } from "@prisma/client";

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const game = await prisma.game.findUnique({ where: { slug: params.slug } });
  if (!game) return { title: "Game Not Found" };
  return {
    title: `${game.title} - Best Price`,
    description: `Compare prices for ${game.title} across official Steam and third-party resellers.`,
  };
}

type OfferWithStore = {
  id: string;
  title: string | null;
  url: string;
  currentPrice: number;
  currency: string;
  priceRub: number;
  region: string;
  type: string;
  store: { name: string };
};

// Prices are only ever compared within a section: a rental is temporary access
// to someone else's account, so it isn't the same purchase as a key you keep.
const SECTIONS: { type: string; label: string; blurb: string }[] = [
  {
    type: "KEY",
    label: "Steam Keys",
    blurb: "A key you activate on your own Steam account. The game stays yours.",
  },
  {
    type: "GIFT",
    label: "Steam Gifts",
    blurb: "Sent as a Steam gift that you accept. The game stays yours.",
  },
  {
    type: "ACCOUNT",
    label: "Accounts & Rentals",
    blurb:
      "Temporary access to a shared account. Much cheaper, but you don't own the game and can lose access — check the seller's terms.",
  },
];

/**
 * Turns the current price into something a visitor can judge. "400 ₽" means
 * nothing on its own; "400 ₽, normally 480 ₽, lowest seen 350 ₽" does.
 *
 * Needs at least a few snapshots before it says anything — a "lowest ever" drawn
 * from one reading is just the current price wearing a hat.
 */
function PriceContext({
  stats,
  cheapest,
  currency,
  rates,
}: {
  stats?: PriceStats;
  cheapest?: OfferWithStore;
  currency: Currency;
  rates: Rates;
}) {
  if (!stats || !cheapest || stats.samples < 3) return null;

  const nowRub = cheapest.priceRub;
  const price = (rub: number) => formatPrice(rub, "RUB", currency, rates);
  const cheaperThanUsual = Math.round((1 - nowRub / stats.typicalRub) * 100);

  return (
    <div className="flex items-center gap-2 mt-1">
      <p className="text-sm text-muted-foreground">
        {cheaperThanUsual >= 10 && (
          <span className="text-green-500 font-medium">
            {cheaperThanUsual}% below its usual price.{" "}
          </span>
        )}
        Typically {price(stats.typicalRub)}, lowest seen {price(stats.lowestRub)}
        <span className="text-xs"> (from {stats.samples} checks)</span>
      </p>
      <Sparkline points={stats.series.map((p) => p.priceRub)} className="shrink-0" />
    </div>
  );
}

function OfferSection({
  label,
  blurb,
  offers,
  currency,
  rates,
  stats,
}: {
  label: string;
  blurb: string;
  offers: OfferWithStore[];
  currency: Currency;
  rates: Rates;
  stats?: PriceStats;
}) {
  const cheapest = offers[0];
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-xl font-semibold tracking-tight">{label}</h3>
        <p className="text-sm text-muted-foreground">{blurb}</p>
        <PriceContext stats={stats} cheapest={cheapest} currency={currency} rates={rates} />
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
                  <TableCell className="whitespace-nowrap">{regionLabel(offer.region)}</TableCell>
                  <TableCell className="text-right font-bold whitespace-nowrap">
                    {formatPrice(offer.currentPrice, offer.currency, currency, rates)}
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
                  No {label.toLowerCase()} found for this game in your region.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function OffersSkeleton() {
  return (
    <div className="space-y-8">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> Checking live prices across resellers…
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-32 w-full" />
        </div>
      ))}
    </div>
  );
}

/** How long a first visit waits for a game's DLC list before giving up on it. */
const DLC_WAIT_MS = 15_000;

/**
 * The Region cell. Most listings don't say where they work, and the honest
 * answer for those is a dash — the column used to print "RU" for them because
 * that was the parser's default, which is exactly the claim we couldn't make.
 */
function regionLabel(region: string): string {
  if (region === REGION_UNKNOWN || !region) return "—";
  if (region === "GLOBAL") return "Global";
  return region.split(",").join(" · ");
}

/**
 * Shown when we can't yet tell this game's DLC from the game itself, which is
 * only possible on a game nobody has opened before. Withholding the comparison
 * is the deliberate choice: an unfiltered list sells add-ons as the base game,
 * and a missing price is a better failure than a wrong one.
 */
function VerifyingDlc() {
  return (
    <div className="rounded-md border border-dashed p-8 text-center text-muted-foreground">
      <p className="font-medium text-foreground">Checking this game&apos;s add-ons…</p>
      <p className="mt-2 text-sm">
        We&apos;re asking Steam which listings are DLC rather than the game itself, so we
        don&apos;t show you an add-on at the price of the full game. This only happens the
        first time someone looks a game up. Refresh in a moment.
      </p>
    </div>
  );
}

/**
 * Async server component: scrapes live prices on demand (cached), then renders
 * the comparison. Wrapped in <Suspense> so the page header shows instantly and
 * prices stream in when ready.
 */
async function OffersPanel({ game, region }: { game: Game; region: Region }) {
  if (region.stores.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-8 text-center text-muted-foreground">
        No partner resellers are configured for {region.flag} {region.label} yet — only the
        official Steam price is shown. Switch region in the header to compare reseller prices.
      </div>
    );
  }

  // Nothing may be shown until we know which listings are this game's DLC.
  // Without the list, "Factorio: Space Age" reads as a Factorio key at four
  // times the price of the real one. A game we already know about answers
  // instantly; a freshly-searched one is fetched here, bounded, because the
  // median game has 1 DLC but the worst has 200 (see dlc-catalog.ts).
  const dlc = await dlcNamesWithin(game, DLC_WAIT_MS);
  if (!dlc.ready) return <VerifyingDlc />;

  await ensureFreshOffers(game, dlc.names);
  const [offers, rates, stats] = await Promise.all([
    prisma.offer.findMany({
      where: { gameId: game.id, isAvailable: true, store: { name: { in: region.stores } } },
      include: { store: true },
      // priceRub, not currentPrice: stores price in different currencies.
      orderBy: { priceRub: "asc" },
    }),
    getRubRates(),
    getPriceStats(game.id),
  ]);

  // A listing that names its regions and doesn't name this one can't be bought
  // here, so it must not be ranked here — a 30 ₽ Kazakh key is not Russia's
  // best price, it's not a Russian price at all. Listings that say nothing are
  // kept: see `regionCovers`.
  const available = offers.filter((o) => regionCovers(o.region, region.code));
  const byType = (type: string) =>
    available.filter((o) => o.type === type) as OfferWithStore[];
  const hiddenByRegion = offers.length - available.length;

  // Offers are cached for hours, so say when we last looked rather than letting
  // a stale price pass for a live one.
  const checkedAt = available.reduce<Date | null>(
    (newest, o) => (!newest || o.lastVerifiedAt > newest ? o.lastVerifiedAt : newest),
    null
  );

  return (
    <div className="space-y-8">
      {hiddenByRegion > 0 && (
        <p className="text-sm text-muted-foreground -mt-2">
          {hiddenByRegion} listing{hiddenByRegion === 1 ? "" : "s"} hidden: the seller states
          regions that don&apos;t include {region.flag} {region.label}.
        </p>
      )}
      {checkedAt && (
        <p className="text-sm text-muted-foreground -mt-2">
          Prices checked {describeAge(checkedAt)}.
        </p>
      )}
      {SECTIONS.map((s) => (
        <OfferSection
          key={s.type}
          label={s.label}
          blurb={s.blurb}
          offers={byType(s.type)}
          currency={region.currency}
          rates={rates}
          stats={stats.get(s.type)}
        />
      ))}
    </div>
  );
}

/** "Where to buy" — the local resellers configured for the visitor's region. */
function ResellerList({ region }: { region: Region }) {
  const catalog = new Map(getStoreCatalog().map((s) => [s.name, s]));
  const stores = region.stores
    .map((name) => catalog.get(name))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .map((s) => ({ ...s, live: isStoreLive(s.name) }));

  if (stores.length === 0) return null;

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-xl font-semibold tracking-tight">Local resellers in {region.flag} {region.label}</h3>
        <p className="text-sm text-muted-foreground">
          Stores that serve your region — each sells Steam keys, gifts and accounts.
          Live prices above come from the ones marked “compared”.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {stores.map((s) => (
          <a
            key={s.name}
            href={s.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-md border p-3 hover:border-primary/50 transition-colors"
          >
            <span className="font-medium">{s.name}</span>
            <span className="flex items-center gap-2">
              <Badge variant={s.live ? "default" : "outline"} className={s.live ? "bg-green-600 hover:bg-green-600" : "text-muted-foreground"}>
                {s.live ? "compared" : "browse"}
              </Badge>
              <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

export default async function GamePage({ params }: { params: { slug: string } }) {
  let game = await prisma.game.findUnique({ where: { slug: params.slug } });
  if (!game) notFound();

  game = await ensureEnriched(game);

  const region = getRegion();
  const steam = await fetchSteamRegionalPrice(game.steamAppId, region.steamCc);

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
              <Badge variant="default" className="bg-green-600">Available on Steam {region.flag} {region.code}</Badge>
            ) : (
              <Badge variant="destructive">Not sold on Steam {region.flag} {region.code}</Badge>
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
            Showing resellers for {region.flag} {region.label}
          </span>
        </div>

        <Suspense fallback={<OffersSkeleton />}>
          <OffersPanel game={game} region={region} />
        </Suspense>

        <ResellerList region={region} />
      </div>
    </div>
  );
}
