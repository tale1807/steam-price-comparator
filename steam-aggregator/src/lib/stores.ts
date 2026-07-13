import storesData from "../config/stores.json";

/**
 * Pure store-catalog metadata (no scraper code). Safe to import from the Next
 * app / React Server Components. The scraper *functions* live in
 * src/lib/scraping/registry.ts, which pulls in Playwright and must stay out of
 * the web bundle.
 */

export interface StoreCatalogEntry {
  name: string;
  url: string;
  scraper: string | null;
}

const CATALOG = storesData.stores as StoreCatalogEntry[];

export function getStoreCatalog(): StoreCatalogEntry[] {
  return CATALOG;
}

/** A store is "live" if the catalog assigns it a scraper implementation. */
export function isStoreLive(name: string): boolean {
  const entry = CATALOG.find((s) => s.name === name);
  return !!entry?.scraper;
}
