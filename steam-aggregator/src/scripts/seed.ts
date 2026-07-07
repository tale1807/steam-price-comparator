import { prisma } from '../lib/db/prisma';

async function main() {
  console.log("Seeding initial data...");

  // Seed Stores
  const stores = [
    { name: 'Plati.market', url: 'https://plati.market' },
    { name: 'Steambuy', url: 'https://steambuy.com' },
    { name: 'Kupikod', url: 'https://kupikod.com' }
  ];

  for (const store of stores) {
    await prisma.store.upsert({
      where: { name: store.name },
      update: {},
      create: store,
    });
  }
  console.log("Stores seeded.");

  // Seed a test Game (e.g., Helldivers 2, which is unavailable in RU, and Cyberpunk 2077)
  const games = [
    {
      steamAppId: 553850,
      title: 'HELLDIVERS 2',
      slug: 'helldivers-2',
      isAvailableInRu: false,
    },
    {
      steamAppId: 1091500,
      title: 'Cyberpunk 2077',
      slug: 'cyberpunk-2077',
      isAvailableInRu: true,
      steamPriceRu: 2999.00
    }
  ];

  for (const game of games) {
     await prisma.game.upsert({
       where: { steamAppId: game.steamAppId },
       update: {},
       create: game
     });
  }

  console.log("Games seeded.");
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
