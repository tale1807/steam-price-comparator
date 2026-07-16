import { scrapePlati } from './plati';
import { scrapeSteambuy } from './steambuy';
import { scrapeSteampay } from './steampay';
import { scrapeGgsel } from './ggsel';
import { scrapeKupikod } from './kupikod';
import { scrapeIgm } from './igm';
import { scrapeZakaZaka } from './zakazaka';
import { scrapeYuplay } from './yuplay';
import { getStoreCatalog } from '../stores';

export interface ScrapedOffer {
  url: string;
  title: string;
  currentPrice: number;
  originalPrice?: number;
  /** ISO code of currentPrice. Required: not every store prices in roubles. */
  currency: string;
  discountPercent?: number;
  region: string;
  type: string;
}

/** What a scraper is given about the game it's looking for. */
export interface ScrapeContext {
  title: string;
  /** Steam appId. A store that exposes it can match exactly — see `kupikod`. */
  steamAppId: number;
  /** Steam's DLC names for this game (`Game.dlcNames`). */
  dlcNames: string[];
  /**
   * Titles of the other games we track, so a listing bundling this game with
   * another can be spotted (see `namesRivalGame`). Only tracked games can be
   * recognised as the "other" game, which is enough — those are the ones whose
   * ranking a two-game bundle would distort.
   */
  otherGameTitles: string[];
}

export type ScrapeFn = (ctx: ScrapeContext) => Promise<ScrapedOffer[]>;

// Implemented scrapers, keyed by the `scraper` id used in stores.json.
// Stores whose id is missing here (or null in the catalog) are "pending":
// catalogued and shown in coverage, but with no live offers until a scraper
// is built.
//
// All scrapers are plain `fetch` (no Playwright), so this is safe to import
// from the Next app / route handlers for on-demand scraping.
const SCRAPERS: Record<string, ScrapeFn> = {
  plati: scrapePlati,
  steambuy: scrapeSteambuy,
  steampay: scrapeSteampay,
  ggsel: scrapeGgsel,
  kupikod: scrapeKupikod,
  igm: scrapeIgm,
  zakazaka: scrapeZakaZaka,
  yuplay: scrapeYuplay,
};

export function getScraperForStore(name: string): ScrapeFn | null {
  const entry = getStoreCatalog().find((s) => s.name === name);
  if (!entry?.scraper) return null;
  return SCRAPERS[entry.scraper] ?? null;
}

export { getStoreCatalog };
