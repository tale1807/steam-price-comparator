import { scrapePlati } from './plati';
import { scrapeSteambuy } from './steambuy';
import { scrapeSteampay } from './steampay';
import { scrapeGgsel } from './ggsel';
import { getStoreCatalog } from '../stores';

export interface ScrapedOffer {
  url: string;
  title: string;
  currentPrice: number;
  originalPrice?: number;
  discountPercent?: number;
  region: string;
  type: string;
}

export type ScrapeFn = (query: string) => Promise<ScrapedOffer[]>;

// Implemented scrapers, keyed by the `scraper` id used in stores.json.
// Stores whose id is missing here (or null in the catalog) are "pending":
// catalogued and shown in coverage, but with no live offers until a scraper
// is built. Kupikod is intentionally pending — its endpoint was retired.
//
// NOTE: this module imports Playwright-backed scrapers, so it must only be
// imported by the sync scripts — never by the Next app. UI code that needs
// catalog metadata should import from `@/lib/stores` instead.
const SCRAPERS: Record<string, ScrapeFn> = {
  plati: scrapePlati,
  steambuy: scrapeSteambuy,
  steampay: scrapeSteampay,
  ggsel: scrapeGgsel,
};

export function getScraperForStore(name: string): ScrapeFn | null {
  const entry = getStoreCatalog().find((s) => s.name === name);
  if (!entry?.scraper) return null;
  return SCRAPERS[entry.scraper] ?? null;
}

export { getStoreCatalog };
