import { prisma } from '../lib/db/prisma';
import { getStoreCatalog, getScraperForStore } from '../lib/scraping/registry';
import { parseDlcNames } from '../lib/dlc-names';

async function updateOffersForGame(game: any, storesByName: Map<string, { id: string }>) {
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
    const results = await scraper({
      title: game.title,
      steamAppId: game.steamAppId,
      dlcNames: parseDlcNames(game.dlcNames),
    });

    for (const offer of results) {
      await prisma.offer.upsert({
        where: { url: offer.url },
        update: {
          title: offer.title,
          currentPrice: offer.currentPrice,
          originalPrice: offer.originalPrice,
          discountPercent: offer.discountPercent,
          isAvailable: true,
          lastVerifiedAt: new Date(),
        },
        create: {
          gameId: game.id,
          storeId: store.id,
          url: offer.url,
          title: offer.title,
          currentPrice: offer.currentPrice,
          originalPrice: offer.originalPrice,
          discountPercent: offer.discountPercent,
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

  const games = await prisma.game.findMany();
  console.log(`Syncing offers for ${games.length} games across live stores...`);
  for (const game of games) {
    await updateOffersForGame(game, storesByName);
    // Be polite between games to avoid hammering the marketplaces.
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log('\nSync complete.');
}

if (require.main === module) {
  syncAllPrices().finally(() => prisma.$disconnect());
}
