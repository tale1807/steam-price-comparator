import { prisma } from '../lib/db/prisma';
import { scrapePlati } from '../lib/scraping/plati';
import { scrapeSteambuy } from '../lib/scraping/steambuy';
import { scrapeKupikod } from '../lib/scraping/kupikod';

async function updateOffersForGame(game: any) {
  console.log(`\nSyncing prices for: ${game.title}`);

  const stores = await prisma.store.findMany();
  const platiStore = stores.find(s => s.name === 'Plati.market');
  const steambuyStore = stores.find(s => s.name === 'Steambuy');
  const kupikodStore = stores.find(s => s.name === 'Kupikod');

  const allOffers = [];

  if (platiStore) {
      console.log(` Scraping Plati for ${game.title}...`);
      const platiResults = await scrapePlati(game.title);
      allOffers.push(...platiResults.map(o => ({ ...o, storeId: platiStore.id })));
  }

  if (steambuyStore) {
      console.log(` Scraping Steambuy for ${game.title}...`);
      const steambuyResults = await scrapeSteambuy(game.title);
      allOffers.push(...steambuyResults.map(o => ({ ...o, storeId: steambuyStore.id })));
  }

  if (kupikodStore) {
      console.log(` Scraping Kupikod for ${game.title}...`);
      const kupikodResults = await scrapeKupikod(game.title);
      allOffers.push(...kupikodResults.map(o => ({ ...o, storeId: kupikodStore.id })));
  }

  console.log(` Found ${allOffers.length} total offers.`);

  for (const offer of allOffers) {
      await prisma.offer.upsert({
          where: { url: offer.url },
          update: {
              title: offer.title,
              currentPrice: offer.currentPrice,
              originalPrice: offer.originalPrice,
              discountPercent: offer.discountPercent,
              isAvailable: true,
              lastVerifiedAt: new Date()
          },
          create: {
              gameId: game.id,
              storeId: offer.storeId,
              url: offer.url,
              title: offer.title,
              currentPrice: offer.currentPrice,
              originalPrice: offer.originalPrice,
              discountPercent: offer.discountPercent,
              region: offer.region,
              type: offer.type,
          }
      });
  }
}

async function main() {
  const games = await prisma.game.findMany({ take: 5 }); // Just take a few for MVP sync test
  for (const game of games) {
      await updateOffersForGame(game);
  }
  console.log("\nSync complete.");
}

main().finally(() => prisma.$disconnect());
