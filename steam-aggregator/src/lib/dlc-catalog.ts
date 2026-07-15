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
 * Steam's app-info for an app, via api.steamcmd.net — a proxy for the data the
 * `steamcmd` client sees, which the public store API doesn't expose.
 *
 * Third-party, so every caller here treats it as optional: if it's down or
 * changes shape, we fall back to store-API-only behaviour rather than fail.
 *
 * `ok` distinguishes "the service answered and knows nothing about this app"
 * from "the service didn't answer". They look the same and mean opposite
 * things: the first is evidence an app is purged, the second is no evidence at
 * all — and `dlcName` decides whether to discard a whole list based on which.
 */
type SteamcmdResult = { ok: true; app: Record<string, any> | null } | { ok: false };

async function steamcmdInfo(appId: number): Promise<SteamcmdResult> {
  try {
    const res = await axios.get(`https://api.steamcmd.net/v1/info/${appId}`, { timeout: 20000 });
    if (res.data?.status !== 'success') return { ok: false };
    return { ok: true, app: res.data?.data?.[String(appId)] ?? null };
  } catch {
    return { ok: false };
  }
}

/**
 * Every DLC appId for a game, from both sources Steam offers, because neither
 * is complete and neither is a superset of the other:
 *
 *   - The store API's `dlc` array silently omits older DLC. For Stellaris it
 *     returns 32 and leaves out Utopia, Synthetic Dawn and Humanoids Species
 *     Pack — which duly showed up in the Steam Keys section.
 *   - App-info's `extended.listofdlc` catches those, but is capped at 64
 *     entries. Cities: Skylines (76), Euro Truck Simulator 2 (108) and Monster
 *     Hunter: World (200) all report exactly 64, so it truncates silently.
 *
 * Measured union vs the better single source: Stellaris 32 → 53,
 * Cities: Skylines 76 → 87, Euro Truck Simulator 2 108 → 110.
 */
async function dlcAppIds(appId: number): Promise<number[] | null> {
  const meta = await appDetails(appId);
  if (!meta?.data) return null; // couldn't even read the game — not a "no DLC" answer
  const fromStore: number[] = meta.data.dlc ?? [];

  const info = await steamcmdInfo(appId);
  const raw = info.ok ? info.app?.extended?.listofdlc : undefined;
  const fromAppInfo: number[] = raw
    ? String(raw)
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
    : [];

  // Deduped without iterating a Set: the scripts compile to a target that would
  // need --downlevelIteration for that, and this module has to stay importable
  // by ts-node (see the note at the top).
  const seen: Record<number, true> = {};
  const union: number[] = [];
  for (const id of fromStore.concat(fromAppInfo)) {
    if (!seen[id]) {
      seen[id] = true;
      union.push(id);
    }
  }
  return union;
}

/**
 * `gone`: both sources say, definitively, that this app no longer exists.
 * `unknown`: we couldn't find out. The difference decides whether one id can
 * discard an entire game's DLC list — see `fetchDlcNames`.
 */
type NameLookup = { kind: 'name'; name: string } | { kind: 'gone' } | { kind: 'unknown' };

/**
 * A DLC's name, asked for in the order that costs least and concedes last.
 *
 * Steam answers "you're throttled" and "this app is gone" identically, with
 * HTTP 200 and `success: false`. That ambiguity is the whole reason for the
 * retry loop — and the reason a list is thrown away rather than cached partial.
 *
 * The union makes that ambiguity expensive and then unresolvable. Stellaris
 * brings eight delisted apps (447680-7, "Symbols of Domination" among them),
 * each costing 35s of backoff to learn what app-info answers instantly; and
 * three purged ones (461071, 461073, 461461) that no source can name at all,
 * which under a strict rule means Stellaris never gets a list.
 *
 * So app-info arbitrates. A `gone` verdict needs both sources to agree: Steam
 * still refusing after the full backoff, AND app-info answering that it holds
 * nothing for this id. If app-info is merely unreachable we have no second
 * opinion, so the answer is `unknown` and the caller keeps the old guarantee.
 */
async function dlcName(id: number): Promise<NameLookup> {
  const first = await appDetails(id); // no retries yet — cheap common case
  if (first?.success && first.data?.name) return { kind: 'name', name: first.data.name as string };

  const info = await steamcmdInfo(id);
  if (info.ok) {
    const name = info.app?.common?.name;
    if (typeof name === 'string' && name) return { kind: 'name', name };
  }

  // Might genuinely have been throttling — now it's worth paying for backoff.
  const retried = await appDetails(id, undefined, true);
  if (retried?.success && retried.data?.name) {
    return { kind: 'name', name: retried.data.name as string };
  }

  // `retried` is non-null only when Steam actually responded and said no. A
  // null means the request itself failed, which is not evidence of anything.
  const steamSaysNo = retried != null && !retried.success;
  return steamSaysNo && info.ok ? { kind: 'gone' } : { kind: 'unknown' };
}

/**
 * Names for a set of DLC appIds. One request each — which is why a game's list
 * is cached rather than fetched per scrape.
 *
 * Returns null if any id is `unknown`. A partial list is worse than none: it
 * gets cached as the authoritative answer and silently stops filtering the DLC
 * it's missing. That already happened once — a throttled run resolved 59 of
 * Cities: Skylines' 76 add-ons and let "All That Jazz" through as the base game.
 *
 * A `gone` id is skipped instead, and doesn't spoil the list. It carries no name
 * to filter by and no store can be selling it, so dropping it loses nothing —
 * whereas failing on it would mean Stellaris, which has three, could never have
 * a list at all.
 */
async function fetchDlcNames(dlcIds: number[]): Promise<string[] | null> {
  const names: string[] = [];
  for (const id of dlcIds) {
    const result = await dlcName(id);
    if (result.kind === 'unknown') return null;
    if (result.kind === 'name') names.push(result.name);
  }
  return names;
}

/**
 * Look up a game's DLC ids and resolve them all to names. Null on any failure.
 *
 * The one way to build a DLC list — shared by the request path and
 * `enrich-games`, so the nightly refresh can't quietly use a narrower source
 * than a visitor's first page view.
 */
export async function resolveDlcNames(appId: number): Promise<string[] | null> {
  const dlcIds = await dlcAppIds(appId);
  if (!dlcIds) return null;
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
