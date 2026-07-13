import axios from 'axios';
import { prisma } from '../lib/db/prisma';

/**
 * Backfills visual/metadata fields (cover image + description) for every game
 * from Steam's public appdetails API.
 *
 * Note: we intentionally query without cc=ru here. The RU storefront returns
 * success:false for many titles when queried from outside Russia, but the
 * game's name/description/artwork are region-independent. RU availability and
 * price (steamPriceRu) are curated separately and are NOT touched by this script.
 */

const CDN_HEADER = (appId: number) =>
  `https://cdn.steamstatic.com/steam/apps/${appId}/header.jpg`;

async function fetchMeta(appId: number) {
  try {
    const res = await axios.get(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&l=en`,
      { timeout: 15000 }
    );
    const app = res.data?.[appId.toString()];
    if (!app?.success || !app.data) return null;
    return {
      name: app.data.name as string | undefined,
      headerImage: (app.data.header_image as string | undefined) || CDN_HEADER(appId),
      description: app.data.short_description as string | undefined,
    };
  } catch (e: any) {
    console.warn(`  Steam API failed for ${appId}: ${e.message}`);
    return null;
  }
}

async function main() {
  const games = await prisma.game.findMany();
  console.log(`Enriching ${games.length} games with Steam artwork & descriptions...`);

  for (const game of games) {
    const meta = await fetchMeta(game.steamAppId);
    // Always guarantee an image, even if the API call failed.
    const headerImage = meta?.headerImage || CDN_HEADER(game.steamAppId);

    await prisma.game.update({
      where: { id: game.id },
      data: {
        headerImage,
        description: meta?.description ?? game.description,
      },
    });
    console.log(`  ✓ ${game.title} -> image + ${meta?.description ? 'description' : 'image only'}`);
  }

  console.log('Enrichment complete.');
}

main().finally(() => prisma.$disconnect());
