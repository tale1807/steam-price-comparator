import { prisma } from '../lib/db/prisma';
import { appDetails, fetchDlcNames } from '../lib/dlc-catalog';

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

    // Only fetch the DLC list when we don't already have one — it's the slow
    // part. A failed lookup must leave the column NULL rather than cache an
    // empty list, or the next run would treat "we got rate-limited" as
    // "this game has no DLC" forever.
    let dlcNames = game.dlcNames;
    if (!dlcNames && meta?.data) {
      const dlcIds: number[] = meta.data.dlc ?? [];
      if (!dlcIds.length) {
        dlcNames = JSON.stringify([]);
      } else {
        const names = await fetchDlcNames(dlcIds);
        if (names) dlcNames = JSON.stringify(names);
        else console.warn(`  ! ${game.title}: DLC lookup incomplete, will retry next run`);
      }
    }

    await prisma.game.update({
      where: { id: game.id },
      data: { headerImage, description, isAvailableInRu, steamPriceRu, dlcNames },
    });
    const dlcCount = dlcNames ? JSON.parse(dlcNames).length : 0;
    console.log(
      `  ✓ ${game.title} -> RU available: ${isAvailableInRu}${steamPriceRu != null ? ` (${steamPriceRu} ₽)` : ''}${dlcCount ? `, ${dlcCount} DLC` : ''}`
    );
  }

  console.log('Enrichment complete.');
}

if (require.main === module) {
  enrichGames().finally(() => prisma.$disconnect());
}
