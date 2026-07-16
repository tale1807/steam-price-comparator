import { prisma } from '../lib/db/prisma';
import { getStoreCatalog, getScraperForStore } from '../lib/scraping/registry';
import { parseDlcNames } from '../lib/dlc-names';
import { getRubRates } from '../lib/currency';
import {
  offerPriceFields,
  pruneMisclassifiedHistory,
  recordPriceHistory,
  retireMissingOffers,
} from '../lib/offers';

async function updateOffersForGame(
  game: any,
  storesByName: Map<string, { id: string }>,
  rates: Awaited<ReturnType<typeof getRubRates>>,
  otherGameTitles: string[]
) {
  console.log(`\nSyncing prices for: ${game.title}`);

  for (const entry of getStoreCatalog()) {
    const scraper = getScraperForStore(entry.name);
    if (!scraper) continue; // pending store — catalogued but no live scraper yet

    const store = storesByName.get(entry.name);
    if (!store) {
      console.warn(`  Store "${entry.name}" is not seeded; run seed.ts first. Skipping.`);
      continue;
    }

    console.log(`  Scraping ${entry.name}...`);
    let results;
    try {
      results = await scraper({
        title: game.title,
        steamAppId: game.steamAppId,
        dlcNames: parseDlcNames(game.dlcNames),
        otherGameTitles,
      });
    } catch (error) {
      // Leave this store's existing offers alone: a failed scrape says nothing
      // about whether its listings are still there. Also stops one broken store
      // from aborting the whole run.
      console.warn(`   ! ${entry.name} failed, keeping existing offers:`, error);
      continue;
    }

    // The scrape completed, so anything it didn't return is genuinely gone.
    const retired = await retireMissingOffers(game.id, store.id, results.map((o) => o.url));
    if (retired > 0) console.log(`   ${retired} listing(s) no longer sold, un-listed.`);

    for (const offer of results) {
      const price = offerPriceFields(offer, rates);
      if (!price) {
        console.warn(`   ! skipping ${offer.currency} offer, no FX rate: ${offer.url}`);
        continue;
      }
      await prisma.offer.upsert({
        where: { url: offer.url },
        update: {
          // Re-home the listing to the game that just claimed it — the same URL
          // can surface under two tracked games (a base game and its sequel),
          // and without this the upsert leaves it under whichever game first
          // stored it. See the fuller note in ensureFreshOffers.
          gameId: game.id,
          title: offer.title,
          ...price,
          // Kept in step with ensureFreshOffers: an offer's type has to be
          // re-decided on every refresh, or classifier fixes never reach the
          // offers already in the table. See the note there.
          region: offer.region,
          type: offer.type,
          isAvailable: true,
          lastVerifiedAt: new Date(),
        },
        create: {
          gameId: game.id,
          storeId: store.id,
          url: offer.url,
          title: offer.title,
          ...price,
          region: offer.region,
          type: offer.type,
        },
      });
    }
    console.log(`   ${results.length} offers from ${entry.name}.`);
  }
}

export async function syncAllPrices() {
  const stores = await prisma.store.findMany();
  const storesByName = new Map(stores.map((s) => [s.name, { id: s.id }]));

  const rates = await getRubRates();
  const games = await prisma.game.findMany();
  const allTitles = games.map((g) => g.title);
  console.log(`Syncing offers for ${games.length} games across live stores...`);
  for (const game of games) {
    // Every other game's title, for the two-game-bundle check (`namesRivalGame`).
    const otherGameTitles = allTitles.filter((t) => t !== game.title);
    await updateOffersForGame(game, storesByName, rates, otherGameTitles);
    const dropped = await pruneMisclassifiedHistory(
      game.id,
      game.title,
      parseDlcNames(game.dlcNames),
      otherGameTitles
    );
    if (dropped > 0) console.log(`   ${dropped} snapshot(s) of listings that were never the game.`);
    await recordPriceHistory(game.id);
    // Be polite between games to avoid hammering the marketplaces.
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log('\nSync complete.');
}

if (require.main === module) {
  syncAllPrices().finally(() => prisma.$disconnect());
}
