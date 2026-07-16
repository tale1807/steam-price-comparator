import type { ScrapeContext, ScrapedOffer } from './registry';
import { isRelevant, isSteamListing } from './relevance';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

interface YuplayProduct {
  name?: string;
  link?: string;
  price?: string;
  base_price?: string;
  currency_code?: string;
  discount?: { value?: string; part?: number } | null;
}

function num(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Yuplay — the one store here that isn't RU-market. yuplay.ru now redirects to
 * yuplay.com, and it prices in EUR/USD/GBP/CAD with no rouble option, which is
 * why offers carry their own currency rather than being assumed roubles.
 *
 * `?platforms=steam` is the store's own filter and it's load-bearing: the API
 * exposes no activation field on a product (`activations` is always null), so
 * without it there'd be no way to tell a Steam key from a Ubisoft Connect or
 * PlayStation one, and we'd list other platforms as Steam.
 *
 * Their search is loose in the usual way ("Portal 2" also returns Mortal Kombat
 * and POSTAL 4, on "ortal"), so the shared relevance rules still filter.
 */
export async function scrapeYuplay({ title, dlcNames, otherGameTitles }: ScrapeContext): Promise<ScrapedOffer[]> {
  const results: ScrapedOffer[] = [];
  try {
    const res = await fetch(
      `https://www.yuplay.com/api/products/?search=${encodeURIComponent(title)}&platforms=steam`,
      { headers: { 'User-Agent': UA, Accept: 'application/json' } }
    );
    if (!res.ok) return [];

    const data = await res.json();
    for (const p of (data?.products ?? []) as YuplayProduct[]) {
      const name = (p.name || '').trim();
      const price = num(p.price);
      if (!name || !p.link || price == null) continue;
      if (!isSteamListing(name) || !isRelevant(name, title, dlcNames, otherGameTitles)) continue;

      // Read the currency off the response rather than hardcoding EUR — the
      // store supports several and could serve a different one.
      const currency = (p.currency_code || 'EUR').toUpperCase();
      const wasPrice = num(p.base_price);
      const discounted = wasPrice != null && wasPrice > price;

      results.push({
        url: `https://www.yuplay.com${p.link}`,
        title: name,
        currentPrice: price,
        originalPrice: discounted ? wasPrice : undefined,
        discountPercent: discounted ? Math.round((1 - price / wasPrice) * 100) : undefined,
        currency,
        // An international storefront, not a RU/CIS-restricted one.
        region: 'GLOBAL',
        type: 'KEY',
      });
    }
  } catch (error) {
    console.error('Yuplay scraping failed:', error);
  }

  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5);
}
