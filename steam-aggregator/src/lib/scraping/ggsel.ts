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
 * GGSel (a Digiseller marketplace) searches via its Elasticsearch API:
 *   POST https://api.ggsel.com/elastic/goods/query
 *   { search_term, limit, ... } -> { data: { items: [{ name, url, price_wmr, ... }] } }
 * price_wmr is the RUB price; item.url is a catalog slug. The results mix in
 * GOG/console/currency listings, which the shared relevance filter removes.
 */
export async function scrapeGgsel({
  title: searchQuery,
  dlcNames,
}: ScrapeContext): Promise<ScrapedOffer[]> {
  const results: ScrapedOffer[] = [];
  try {
    const res = await fetch('https://api.ggsel.com/elastic/goods/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': UA,
        'Accept': 'application/json',
        'Origin': 'https://ggsel.net',
        'Referer': 'https://ggsel.net/',
      },
      body: JSON.stringify({
        search_term: searchQuery,
        limit: 60,
        search_after: [],
        is_preorders: false,
        with_filters: false,
        with_categories: false,
        sort: 'sortByRec',
      }),
    });
    if (!res.ok) return results;
    const data: any = await res.json();

    for (const it of data?.data?.items ?? []) {
      if (it.is_active === false) continue;
      const title = (it.name || '').trim();
      if (!it.url || !title) continue;
      if (!isSteamListing(title) || !isRelevant(title, searchQuery, dlcNames)) continue;

      const price = Number(it.price_wmr);
      if (!price || Number.isNaN(price)) continue;

      results.push({
        url: `https://ggsel.net/catalog/product/${it.url}`,
        title,
        currentPrice: price,
        region: classifyRegion(title),
        type: classifyType(title),
      });
    }
  } catch (error) {
    console.error('GGSel scraping failed:', error);
  }

  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 10);
}
