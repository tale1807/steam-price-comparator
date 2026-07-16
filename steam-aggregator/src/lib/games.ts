import type { Game } from '@prisma/client';
import { prisma } from './db/prisma';
import { scrapeGameOffers } from './scraping/scrape-all';
import { getRubRates } from './currency';
import {
  offerPriceFields,
  pruneMisclassifiedHistory,
  recordPriceHistory,
  retireMissingOffers,
} from './offers';

const OFFER_TTL_MS = 6 * 60 * 60 * 1000; // re-scrape at most every 6h
const CDN_HEADER = (appId: number) => `https://cdn.steamstatic.com/steam/apps/${appId}/header.jpg`;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&reg;|&trade;|&copy;/g, '');
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’:]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Create (or update the title of) a game from a Steam appId. Idempotent. */
export async function ensureGame(appId: number, name: string): Promise<Game> {
  const existing = await prisma.game.findUnique({ where: { steamAppId: appId } });
  if (existing) return existing;

  let slug = slugify(name);
  const clash = await prisma.game.findUnique({ where: { slug } });
  if (clash) slug = `${slug}-${appId}`;

  return prisma.game.create({
    data: { steamAppId: appId, title: name, slug, headerImage: CDN_HEADER(appId) },
  });
}

/** Fill in artwork + description from Steam if we don't have them yet. */
export async function ensureEnriched(game: Game): Promise<Game> {
  if (game.description) return game; // already enriched
  try {
    const res = await fetch(
      `https://store.steampowered.com/api/appdetails?appids=${game.steamAppId}&l=en&filters=basic`,
      { headers: { 'User-Agent': UA }, next: { revalidate: 86400 } }
    );
    const data = await res.json();
    const app = data?.[game.steamAppId.toString()];
    if (app?.success && app.data) {
      return prisma.game.update({
        where: { id: game.id },
        data: {
          headerImage: app.data.header_image || CDN_HEADER(game.steamAppId),
          description: app.data.short_description ? decodeEntities(app.data.short_description) : game.description,
        },
      });
    }
  } catch {
    /* keep whatever we have */
  }
  return game;
}

/**
 * Scrape live marketplaces for a game and cache the offers — but only if the
 * cached offers are missing or older than the TTL. Keeps repeat visits instant
 * while the first visit (or a stale one) refreshes from the stores.
 */
export async function ensureFreshOffers(game: Game, dlcNames: string[]): Promise<void> {
  const newest = await prisma.offer.findFirst({
    where: { gameId: game.id },
    orderBy: { lastVerifiedAt: 'desc' },
    select: { lastVerifiedAt: true },
  });
  if (newest && Date.now() - newest.lastVerifiedAt.getTime() < OFFER_TTL_MS) return;

  const stores = await prisma.store.findMany();
  const storeId = new Map(stores.map((s) => [s.name, s.id]));

  // Every other tracked game's title, so a listing bundling this one with
  // another can be spotted (see `namesRivalGame`).
  const otherGameTitles = (
    await prisma.game.findMany({ where: { id: { not: game.id } }, select: { title: true } })
  ).map((g) => g.title);

  // `dlcNames` is passed in rather than read off `game` because the caller has
  // to establish that we actually know the list first. Reading `game.dlcNames`
  // here would turn "not fetched yet" into an empty list, which the filter
  // reads as "this game has no DLC" — see dlc-catalog.ts.
  const perStore = await scrapeGameOffers({
    title: game.title,
    steamAppId: game.steamAppId,
    dlcNames,
    otherGameTitles,
  });
  const rates = await getRubRates();
  for (const { storeName, offers, ok } of perStore) {
    const sid = storeId.get(storeName);
    if (!sid) continue;

    // Only a completed scrape can tell us a listing is gone. A failed one
    // returns the same empty list and would retire the store's whole catalogue.
    if (ok) await retireMissingOffers(game.id, sid, offers.map((o) => o.url));

    for (const offer of offers) {
      const price = offerPriceFields(offer, rates);
      if (!price) continue; // no FX rate — see offerPriceFields
      await prisma.offer.upsert({
        where: { url: offer.url },
        update: {
          // Move the listing to whichever game just scraped and accepted it.
          // A URL is globally unique, but two tracked games can surface the same
          // listing in their store search — "ELDEN RING NIGHTREIGN" turns up
          // under both "Elden Ring" and "Elden Ring Nightreign". The base game
          // rejects and retires it; the sequel accepts it. Without re-homing it
          // here the upsert revived it under the base game's id, so it lingered
          // on the base page even though the sequel is what claimed it.
          gameId: game.id,
          title: offer.title,
          ...price,
          // Re-classify on every refresh. These used to be create-only, which
          // froze an offer's type at whatever the classifier said the first
          // time it was seen: every later fix to the account/DLC rules was
          // inert for offers already stored, and a seller who reworked a
          // listing kept the old verdict forever.
          region: offer.region,
          type: offer.type,
          isAvailable: true,
          lastVerifiedAt: new Date(),
        },
        create: {
          gameId: game.id,
          storeId: sid,
          url: offer.url,
          title: offer.title,
          ...price,
          region: offer.region,
          type: offer.type,
        },
      });
    }
  }

  // Prune before recording, so a fix that lands between two visits clears the
  // old claim in the same pass that establishes the new one.
  await pruneMisclassifiedHistory(game.id, game.title, dlcNames, otherGameTitles);
  await recordPriceHistory(game.id);
}
