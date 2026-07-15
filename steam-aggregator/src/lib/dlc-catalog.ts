import axios from 'axios';
import { prisma } from './db/prisma';
import { parseDlcNames } from './dlc-names';

/**
 * Resolving a game's DLC names from Steam, and caching them on `Game.dlcNames`.
 *
 * Why this exists as its own module: the DLC list is the only thing that can
 * tell a reseller's DLC listing from the base game ("Factorio: Space Age" is an
 * expansion; "Cities: Skylines - Campus Radio" is an add-on), and both the
 * nightly `enrich-games` script and the on-demand request path need it. It used
 * to live only in the script, so a game a visitor discovered by search had no
 * DLC list — and `parseDlcNames(null)` returns `[]`, which the filter reads as
 * "this game has no DLC" rather than "we don't know yet". Factorio's page duly
 * offered `Factorio: Space Age` as a 2517 ₽ Steam key, four times the price of
 * the real 597 ₽ base-game key.
 *
 * Free of Next-only APIs on purpose (plain axios, no `next: { revalidate }`) so
 * the ts-node scripts can import it — `npm run typecheck:scripts` enforces that.
 */

// Steam allows roughly 200 appdetails calls per 5 minutes and answers 429/500
// once you cross it. Pace every call and back off rather than hammering it —
// an un-paced run failed ~220 of its requests. Module-level, so everything in
// this process shares one budget.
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
export async function appDetails(appId: number, cc?: string, retryUnsuccessful = false) {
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
 * Names for a set of DLC appIds. One request each — which is why a game's list
 * is cached rather than fetched per scrape.
 *
 * Returns null unless EVERY id resolved. A partial list is worse than none: it
 * gets cached as the authoritative answer and silently stops filtering the DLC
 * it's missing. That already happened once — a throttled run resolved 59 of
 * Cities: Skylines' 76 add-ons and let "All That Jazz" through as the base game.
 */
export async function fetchDlcNames(dlcIds: number[]): Promise<string[] | null> {
  const names: string[] = [];
  for (const id of dlcIds) {
    const d = await appDetails(id, undefined, true);
    if (!d?.success || !d.data?.name) return null;
    names.push(d.data.name as string);
  }
  return names;
}

/** Look up a game's DLC ids and resolve them all to names. Null on any failure. */
async function resolveDlcNames(appId: number): Promise<string[] | null> {
  const meta = await appDetails(appId);
  if (!meta?.data) return null;
  const dlcIds: number[] = meta.data.dlc ?? [];
  if (!dlcIds.length) return []; // genuinely no DLC — a real, cacheable answer
  return fetchDlcNames(dlcIds);
}

/**
 * Fills in flight, keyed by appId. Two visitors opening the same new game must
 * not each start their own run against a rate-limited API.
 */
const inFlight = new Map<number, Promise<string[] | null>>();

/**
 * Start (or join) a background fill of `Game.dlcNames`, persisting it when the
 * whole list resolves. Failures leave the column NULL so the next attempt
 * retries, rather than caching "we got rate-limited" as "this game has no DLC".
 */
export function fillDlcNames(gameId: string, appId: number): Promise<string[] | null> {
  const existing = inFlight.get(appId);
  if (existing) return existing;

  const run = (async () => {
    try {
      const names = await resolveDlcNames(appId);
      if (names) {
        await prisma.game.update({
          where: { id: gameId },
          data: { dlcNames: JSON.stringify(names) },
        });
      }
      return names;
    } catch {
      return null; // leave the column NULL; a later visit or the cron retries
    } finally {
      inFlight.delete(appId);
    }
  })();

  inFlight.set(appId, run);
  return run;
}

export type DlcReadiness = { ready: true; names: string[] } | { ready: false };

/**
 * The DLC list for a game, if we can have it within `timeoutMs`.
 *
 * A game already has its list (seeded catalog, or a previous visit) → instant.
 * Otherwise this starts the fill and waits, but only briefly: the median game
 * has 1 DLC (~1.5s) while Monster Hunter: World has 200 (~5 minutes), so the
 * tail cannot be allowed to block a page.
 *
 * `ready: false` means "we don't know yet", which is NOT the same as "no DLC" —
 * the caller must withhold the comparison rather than show unfiltered listings.
 * The fill keeps running in the background, so a refresh gets the real answer.
 */
export async function dlcNamesWithin(
  game: { id: string; steamAppId: number; dlcNames: string | null },
  timeoutMs: number
): Promise<DlcReadiness> {
  if (game.dlcNames !== null) return { ready: true, names: parseDlcNames(game.dlcNames) };

  const fill = fillDlcNames(game.id, game.steamAppId);
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), timeoutMs));
  const names = await Promise.race([fill, timeout]);

  // A resolved-but-null fill is a failure, not an empty list. Treat it as
  // unknown too: showing unfiltered prices because Steam rate-limited us is
  // exactly the trade this module exists to refuse.
  return names ? { ready: true, names } : { ready: false };
}
