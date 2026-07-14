import { getStoreCatalog } from '../stores';
import { getScraperForStore, type ScrapedOffer } from './registry';

export type { ScrapedOffer };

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
 * @param dlcNames Steam's DLC names for this game (`Game.dlcNames`), so the
 *   scrapers can drop add-ons whose titles never say "DLC".
 */
export async function scrapeGameOffers(
  title: string,
  dlcNames: string[] = []
): Promise<StoreOffers[]> {
  const liveStores = getStoreCatalog().filter((s) => getScraperForStore(s.name));

  return Promise.all(
    liveStores.map(async (entry) => {
      const scraper = getScraperForStore(entry.name)!;
      const offers = await withTimeout(
        scraper(title, dlcNames).catch(() => [] as ScrapedOffer[]),
        PER_STORE_TIMEOUT_MS,
        []
      );
      return { storeName: entry.name, offers };
    })
  );
}
