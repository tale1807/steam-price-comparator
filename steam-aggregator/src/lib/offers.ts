import { prisma } from './db/prisma';
import { toRub, type Rates } from './currency';
import { isRelevant } from './scraping/relevance';
import type { ScrapedOffer } from './scraping/registry';

/**
 * The price columns for a scraped offer: the seller's own amount and currency,
 * plus the RUB normalisation used for ranking (see `Offer` in schema.prisma).
 *
 * Returns null when the amount can't be normalised — no FX rate for the seller's
 * currency. Such an offer must be skipped rather than stored, because a missing
 * `priceRub` defaults to 0 and would make it the cheapest offer on the site.
 *
 * Shared by both writers (`ensureFreshOffers` and `sync-prices`) so neither can
 * quietly forget to normalise.
 */
export function offerPriceFields(offer: ScrapedOffer, rates: Rates) {
  const priceRub = toRub(offer.currentPrice, offer.currency, rates);
  if (priceRub == null) return null;
  return {
    currentPrice: offer.currentPrice,
    originalPrice: offer.originalPrice,
    currency: offer.currency,
    discountPercent: offer.discountPercent,
    priceRub,
  };
}

/**
 * Retire the offers a store no longer lists.
 *
 * Listings churn constantly — a measured 2 of 31 for one game disappeared
 * within half an hour. Nothing used to un-list them, so a sold-out listing kept
 * its price and its Buy link forever. That skews worse than it sounds: cheap
 * listings sell out first, so dead offers collect exactly where the "Best"
 * badge points.
 *
 * `seenUrls` must come from a scrape that actually succeeded. Passing the empty
 * list from a failed or timed-out store would retire that store's entire
 * catalogue for the game — which is why `StoreOffers.ok` exists.
 *
 * Offers are marked unavailable rather than deleted: the URL is unique, so a
 * listing that comes back is revived by the next upsert, and price history
 * keeps pointing at something real.
 */
export async function retireMissingOffers(
  gameId: string,
  storeId: string,
  seenUrls: string[]
): Promise<number> {
  const { count } = await prisma.offer.updateMany({
    where: { gameId, storeId, isAvailable: true, url: { notIn: seenUrls } },
    data: { isAvailable: false },
  });
  return count;
}

/** Don't record a second snapshot if one is already this recent. */
const SNAPSHOT_MIN_GAP_MS = 60 * 60 * 1000;

/**
 * Snapshot the cheapest current offer per type for a game.
 *
 * Called after a refresh from both paths (`sync-prices` and `ensureFreshOffers`),
 * which can run minutes apart on the same game, so a snapshot is skipped if a
 * recent one exists — the series should track price moves, not page views.
 */
export async function recordPriceHistory(gameId: string): Promise<void> {
  const cheapest = await prisma.offer.groupBy({
    by: ['type'],
    where: { gameId, isAvailable: true },
    _min: { priceRub: true },
  });
  if (cheapest.length === 0) return;

  const since = new Date(Date.now() - SNAPSHOT_MIN_GAP_MS);
  const recent = await prisma.priceHistory.findMany({
    where: { gameId, recordedAt: { gte: since } },
    select: { type: true },
  });
  const alreadyLogged = new Set(recent.map((r) => r.type));

  for (const row of cheapest) {
    const priceRub = row._min.priceRub;
    if (priceRub == null || alreadyLogged.has(row.type)) continue;

    // Which listing held that price — resolved separately because groupBy can't
    // return the row that produced the minimum.
    const winner = await prisma.offer.findFirst({
      where: { gameId, type: row.type, isAvailable: true, priceRub },
      select: { id: true, storeId: true },
    });
    // Nothing to attribute the price to (it sold out mid-refresh) — then we
    // can't stand behind the number later, so we don't record it.
    if (!winner) continue;

    await prisma.priceHistory.create({
      data: { gameId, type: row.type, priceRub, storeId: winner.storeId, offerId: winner.id },
    });
  }
}

/**
 * Drop snapshots taken from listings that were never the game.
 *
 * Every classifier fix leaves the history behind. The listing is retired the
 * moment the rule lands, but its snapshot keeps setting the floor: Cities:
 * Skylines read "typically 346 ₽, lowest 346 ₽" above a table whose cheapest
 * row was 445 ₽ — the 346 ₽ was a Deluxe Upgrade Pack that no longer appears
 * anywhere on the page. Twenty-one series across the catalogue said something
 * like it, and each traced back to a bug we had already fixed: "EA SPORTS FC 25
 * — lowest 25 ₽" was the mispriced gift, "Detroit: Become Human — lowest 189 ₽"
 * the shared account.
 *
 * So the check is re-run rather than remembered. Retired offers keep their
 * titles (see `retireMissingOffers`), which means the current rules can always
 * re-judge the listing a snapshot came from, and a snapshot whose listing no
 * longer qualifies is deleted. Every future fix cleans up after itself.
 *
 * Note this asks the classifier, not the offer's `isAvailable`: a listing that
 * merely sold out was still real, and its price is still evidence of what the
 * game used to cost. Only being *wrong* retracts a snapshot, never being gone.
 */
export async function pruneMisclassifiedHistory(
  gameId: string,
  gameTitle: string,
  dlcNames: string[],
  otherGameTitles: string[] = []
): Promise<number> {
  const rows = await prisma.priceHistory.findMany({
    where: { gameId },
    select: { id: true, offer: { select: { title: true } } },
  });

  const doomed = rows
    .filter(
      (r) =>
        r.offer.title != null &&
        !isRelevant(r.offer.title, gameTitle, dlcNames, otherGameTitles)
    )
    .map((r) => r.id);
  if (doomed.length === 0) return 0;

  const { count } = await prisma.priceHistory.deleteMany({ where: { id: { in: doomed } } });
  return count;
}
