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

// Steam allows roughly 200 appdetails calls per 5 minutes and answers 429/500
// once you cross it. Pace every call and back off rather than hammering it —
// an un-paced run failed ~220 of its requests.
const STEAM_CALL_SPACING_MS = 1500;
let nextCallAt = 0;

async function paced<T>(fn: () => Promise<T>): Promise<T> {
  const wait = nextCallAt - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  nextCallAt = Date.now() + STEAM_CALL_SPACING_MS;
  return fn();
}

/**
 * @param retryUnsuccessful Treat `success: false` as a transient failure worth
 *   retrying. Steam answers a throttled request with **HTTP 200 and
 *   `success: false`** — indistinguishable from "no such app" by status alone.
 *   Callers that would cache the result need the retries; callers that just want
 *   a best-effort answer don't.
 */
async function appDetails(appId: number, cc?: string, retryUnsuccessful = false) {
  const params = new URLSearchParams({ appids: String(appId), l: 'en' });
  if (cc) params.set('cc', cc);
  const url = `https://store.steampowered.com/api/appdetails?${params.toString()}`;

  for (let attempt = 0; attempt < 4; attempt++) {
    const backoff = 5000 * 2 ** attempt; // 5s, 10s, 20s
    try {
      const res = await paced(() => axios.get(url, { timeout: 20000 }));
      const entry = res.data?.[appId.toString()] ?? null;

      if (retryUnsuccessful && !entry?.success && attempt < 3) {
        console.warn(`  Steam success:false for ${appId}; retrying in ${backoff / 1000}s`);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
      return entry;
    } catch (e: any) {
      const status = e.response?.status;
      const retryable = status === 429 || status === 500 || status === 502 || !status;
      if (!retryable || attempt === 3) {
        console.warn(`  Steam API failed for ${appId} (cc=${cc ?? 'neutral'}): ${e.message}`);
        return null;
      }
      console.warn(`  Steam ${status ?? 'network'} for ${appId}; retrying in ${backoff / 1000}s`);
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
  return null;
}

/**
 * Names of a game's DLC, from Steam's own `dlc` list. Resellers sell DLC under
 * names that never contain the word "DLC" ("Cities: Skylines - Campus Radio"),
 * so no keyword rule can spot them — but Steam knows exactly which appIds are
 * add-ons. One request per DLC, which is why this is cached on the Game row and
 * only refreshed by a re-run rather than fetched at scrape time.
 *
 * Returns null unless EVERY id resolved. A partial list is worse than none: it
 * gets cached as the authoritative answer and silently stops filtering the DLC
 * it's missing. That already happened once — a throttled run resolved 59 of
 * Cities: Skylines' 76 add-ons and let "All That Jazz" through as the base game.
 */
async function fetchDlcNames(dlcIds: number[]): Promise<string[] | null> {
  const names: string[] = [];
  for (const id of dlcIds) {
    const d = await appDetails(id, undefined, true);
    if (!d?.success || !d.data?.name) return null;
    names.push(d.data.name as string);
  }
  return names;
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
