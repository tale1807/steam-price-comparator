import { prisma } from '../lib/db/prisma';

async function main() {
  console.log("Seeding fake deals for MVP preview...");

  const game1 = await prisma.game.findFirst({ where: { slug: 'helldivers-2' }});
  const game2 = await prisma.game.findFirst({ where: { slug: 'cyberpunk-2077' }});
  const platiStore = await prisma.store.findFirst({ where: { name: 'Plati.market' }});
  const kupikodStore = await prisma.store.findFirst({ where: { name: 'Kupikod' }});

  if (game1 && platiStore) {
      await prisma.offer.create({
          data: {
              gameId: game1.id,
              storeId: platiStore.id,
              url: 'https://plati.market/helldivers2-fake',
              currentPrice: 3200,
              originalPrice: 4000,
              discountPercent: 20,
              region: 'GLOBAL',
              type: 'GIFT'
          }
      });
  }

  if (game2 && kupikodStore) {
      await prisma.offer.create({
          data: {
              gameId: game2.id,
              storeId: kupikodStore.id,
              url: 'https://kupikod.com/cyberpunk-fake',
              currentPrice: 1499,
              originalPrice: 2999,
              discountPercent: 50,
              region: 'CIS',
              type: 'KEY'
          }
      });
  }
  console.log("Fake deals seeded.");
}

main().finally(() => prisma.$disconnect());
