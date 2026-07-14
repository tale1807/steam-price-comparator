import axios from 'axios';
import { prisma } from '../lib/db/prisma';

/**
 * Backfills game metadata from Steam's public appdetails API:
 *   - artwork + description come from a region-neutral query (region-independent)
 *   - RU availability + RU price come from a cc=ru query
 *
 * Availability is derived from the API, not hardcoded. Steam pulled Russian
 * pricing in 2022, so most paid titles now return success:false for cc=ru
 * (correctly "not sold on Steam RU"). Note: queried from outside Russia this
 * signal is conservative — treat a false as "not purchasable in RU".
 */

const CDN_HEADER = (appId: number) =>
  `https://cdn.steamstatic.com/steam/apps/${appId}/header.jpg`;

async function appDetails(appId: number, cc?: string) {
  const params = new URLSearchParams({ appids: String(appId), l: 'en' });
  if (cc) params.set('cc', cc);
  try {
    const res = await axios.get(
      `https://store.steampowered.com/api/appdetails?${params.toString()}`,
      { timeout: 15000 }
    );
    return res.data?.[appId.toString()] ?? null;
  } catch (e: any) {
    console.warn(`  Steam API failed for ${appId} (cc=${cc ?? 'neutral'}): ${e.message}`);
    return null;
  }
}

export async function enrichGames() {
  const games = await prisma.game.findMany();
  console.log(`Enriching ${games.length} games from the Steam API...`);

  for (const game of games) {
    const meta = await appDetails(game.steamAppId);          // artwork + description
    const ru = await appDetails(game.steamAppId, 'ru');       // RU availability + price

    const headerImage = meta?.data?.header_image || CDN_HEADER(game.steamAppId);
    const description = meta?.data?.short_description ?? game.description;

    const isAvailableInRu = Boolean(ru?.success && ru?.data);
    const steamPriceRu = isAvailableInRu
      ? (ru.data.is_free ? 0 : (ru.data.price_overview ? ru.data.price_overview.final / 100 : null))
      : null;

    await prisma.game.update({
      where: { id: game.id },
      data: { headerImage, description, isAvailableInRu, steamPriceRu },
    });
    console.log(`  ✓ ${game.title} -> RU available: ${isAvailableInRu}${steamPriceRu != null ? ` (${steamPriceRu} ₽)` : ''}`);
  }

  console.log('Enrichment complete.');
}

if (require.main === module) {
  enrichGames().finally(() => prisma.$disconnect());
}
