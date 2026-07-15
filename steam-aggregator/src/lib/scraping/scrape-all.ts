import { getStoreCatalog } from '../stores';
import { getScraperForStore, type ScrapedOffer, type ScrapeContext } from './registry';

export type { ScrapedOffer, ScrapeContext };

export interface StoreOffers {
  storeName: string;
  offers: ScrapedOffer[];
  /**
   * Did the scrape actually complete? An empty `offers` is ambiguous on its own:
   * it means "this store doesn't sell this game" when ok, and "we have no idea"
   * when not. Callers that un-list missing offers must only trust the empty list
   * when ok — otherwise one timeout wipes a store's whole catalogue for a game.
   */
  ok: boolean;
}

const PER_STORE_TIMEOUT_MS = 12000;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

/**
 * Scrape every live store for a game title in parallel. Each store is isolated:
 * a slow or failing store yields an empty list (with ok: false) instead of
 * blocking the rest.
 * All scrapers are plain `fetch` now, so this is safe to call from a request.
 *
 * @param ctx What we know about the game — title, Steam appId and DLC names.
 *   Stores that expose the appId match on it; the rest fall back to titles.
 */
export async function scrapeGameOffers(ctx: ScrapeContext): Promise<StoreOffers[]> {
  const liveStores = getStoreCatalog().filter((s) => getScraperForStore(s.name));

  return Promise.all(
    liveStores.map(async (entry) => {
      const scraper = getScraperForStore(entry.name)!;
      const result = await withTimeout(
        scraper(ctx)
          .then((offers) => ({ ok: true, offers }))
          .catch(() => ({ ok: false, offers: [] as ScrapedOffer[] })),
        PER_STORE_TIMEOUT_MS,
        { ok: false, offers: [] as ScrapedOffer[] }
      );
      return { storeName: entry.name, ...result };
    })
  );
}
