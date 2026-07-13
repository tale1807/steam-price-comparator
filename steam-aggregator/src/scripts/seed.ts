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
  // Steam serves region-independent cover art at a predictable CDN path, so we
  // can seed images without an API call. `enrich-games.ts` later replaces these
  // with the exact API artwork + descriptions.
  const headerImage = (appId: number) =>
    `https://cdn.steamstatic.com/steam/apps/${appId}/header.jpg`;

  // isAvailableInRu / steamPriceRu are intentionally left at their defaults
  // (false / null) here — `enrich-games.ts` sets them from Steam's cc=ru API
  // rather than hardcoding assumptions that quickly go stale.
  const games = [
    {
      steamAppId: 553850,
      title: 'HELLDIVERS 2',
      slug: 'helldivers-2',
      headerImage: headerImage(553850),
    },
    {
      steamAppId: 1091500,
      title: 'Cyberpunk 2077',
      slug: 'cyberpunk-2077',
      headerImage: headerImage(1091500),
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
