import type { ScrapeContext } from './registry';
import { isRelevant, classifyType, classifyRegion } from './relevance';

interface ScrapedOffer {
  url: string;
  title: string;
  currentPrice: number;
  originalPrice?: number;
  discountPercent?: number;
  region: string;
  type: string;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

interface SteambuyItem {
  title: string;
  price: number;
  price_rrc?: number;
  activation?: string;   // e.g. "Steam", "GOG"
  category?: string;     // e.g. "games", "dlc"
  is_gift?: boolean;
  nal?: number;          // stock
  url?: string;
}

/**
 * Steambuy renders its catalog from a `window.initialCatalogData` JSON blob in
 * the search page HTML. Parsing that is far more reliable than scraping the DOM:
 * it carries the real `activation` (Steam vs GOG), `category` (games vs dlc),
 * `is_gift`, and per-currency prices — so we can drop GOG keys and DLC listings
 * cleanly. No Playwright needed.
 */
export async function scrapeSteambuy({
  title: searchQuery,
  dlcNames,
}: ScrapeContext): Promise<ScrapedOffer[]> {
  const results: ScrapedOffer[] = [];
  try {
    const res = await fetch(`https://steambuy.com/catalog/?q=${encodeURIComponent(searchQuery)}`, {
      headers: { 'User-Agent': UA, 'Accept': 'text/html' },
    });
    if (!res.ok) return results;
    const html = await res.text();

    const match = html.match(/window\.initialCatalogData\s*=\s*(\{[\s\S]*?\});/);
    if (!match) return results;

    let items: SteambuyItem[] = [];
    try {
      items = (JSON.parse(match[1]).items ?? []) as SteambuyItem[];
    } catch {
      return results;
    }

    for (const item of items) {
      const title = (item.title || '').trim();
      if (!title || !item.url) continue;

      // Steam PC games only — no GOG/other activations, no DLC/soundtracks.
      if ((item.activation || '').toLowerCase() !== 'steam') continue;
      if ((item.category || 'games').toLowerCase() !== 'games') continue;
      if (item.nal !== undefined && item.nal <= 0) continue;
      if (!isRelevant(title, searchQuery, dlcNames)) continue;

      const currentPrice = Number(item.price);
      if (!currentPrice || Number.isNaN(currentPrice)) continue;

      const originalPrice = item.price_rrc && item.price_rrc > currentPrice ? item.price_rrc : undefined;
      const discountPercent = originalPrice
        ? Math.round(((originalPrice - currentPrice) / originalPrice) * 100)
        : undefined;

      const type = item.is_gift ? 'GIFT' : classifyType(title);
      const fullUrl = item.url.startsWith('http') ? item.url : `https://steambuy.com${item.url}`;

      results.push({
        url: fullUrl,
        title,
        currentPrice,
        originalPrice,
        discountPercent,
        region: classifyRegion(title),
        type,
      });
    }
  } catch (error) {
    console.error('Steambuy scraping failed:', error);
  }

  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 10);
}
