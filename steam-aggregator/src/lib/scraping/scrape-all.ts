import { getStoreCatalog } from '../stores';
import { getScraperForStore, type ScrapedOffer, type ScrapeContext } from './registry';

export type { ScrapedOffer, ScrapeContext };

export interface StoreOffers {
  storeName: string;
  offers: ScrapedOffer[];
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
 * a slow or failing store yields an empty list instead of blocking the rest.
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
      const offers = await withTimeout(
        scraper(ctx).catch(() => [] as ScrapedOffer[]),
        PER_STORE_TIMEOUT_MS,
        []
      );
      return { storeName: entry.name, offers };
    })
  );
}
