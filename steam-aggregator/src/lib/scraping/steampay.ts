import type { ScrapeContext } from './registry';
import { isRelevant, isSteamListing, classifyType, classifyRegion } from './relevance';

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

/**
 * Steampay exposes a JSON search API: GET /api/search?query=...
 * -> { products: [{ url, title, activation, is_available, prices: { rub, ... } }] }
 * Prices are already in RUB. We keep only STEAM-activation, in-stock listings.
 */
export async function scrapeSteampay({
  title: searchQuery,
  dlcNames,
}: ScrapeContext): Promise<ScrapedOffer[]> {
  const results: ScrapedOffer[] = [];
  try {
    const res = await fetch(`https://steampay.com/api/search?query=${encodeURIComponent(searchQuery)}`, {
      headers: { 'User-Agent': UA, 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!res.ok) return results;
    const data: any = await res.json();

    for (const p of data?.products ?? []) {
      const title = (p.title || '').trim();
      if ((p.activation || '').toUpperCase() !== 'STEAM') continue;
      if (String(p.is_available).toLowerCase() !== 'true') continue;
      if (!p.url) continue;
      if (!isSteamListing(title) || !isRelevant(title, searchQuery, dlcNames)) continue;

      const price = parseFloat(p.prices?.rub);
      if (!price || Number.isNaN(price)) continue;

      results.push({
        url: p.url,
        title,
        currentPrice: price,
        region: classifyRegion(title),
        type: classifyType(title),
      });
    }
  } catch (error) {
    console.error('Steampay scraping failed:', error);
  }

  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 10);
}
