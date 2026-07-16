import type { ScrapeContext, ScrapedOffer } from './registry';
import {
  isRelevant,
  isSteamListingWithDescription,
  classifyTypeWithDescription,
  classifyRegionWithDescription,
} from './relevance';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function fetchPlatiItems(query: string): Promise<any[]> {
  const url = `https://plati.io/api/search.ashx?query=${encodeURIComponent(query)}&response=json`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
    if (!res.ok) return [];
    const json = JSON.parse(await res.text());
    return Array.isArray(json?.items) ? json.items : [];
  } catch {
    return [];
  }
}

/**
 * Plati.market (Digiseller) exposes a JSON search API. Prices are in RUB
 * (`price_rur`). Two passes — the plain title and an account-focused query —
 * since account rentals rarely surface in the default search but are often the
 * cheapest option.
 */
export async function scrapePlati({
  title: searchQuery,
  dlcNames,
  otherGameTitles,
}: ScrapeContext): Promise<ScrapedOffer[]> {
  const byType: Record<string, ScrapedOffer[]> = { KEY: [], GIFT: [], ACCOUNT: [] };

  try {
    const rawItems = [
      ...(await fetchPlatiItems(searchQuery)),
      ...(await fetchPlatiItems(`${searchQuery} аккаунт`)),
    ];

    const seen = new Set<string>();
    for (const item of rawItems) {
      const rawTitle = (item.name_eng || item.name || '').trim();
      const title = rawTitle.toLowerCase();

      if (!item.url || seen.has(item.url)) continue;
      if (!isSteamListingWithDescription(rawTitle, item.description)) continue; // Steam PC only
      if (!isRelevant(rawTitle, searchQuery, dlcNames, otherGameTitles)) continue; // right game, not DLC/currency/wrong sequel

      const currentPrice = item.price_rur;
      if (!currentPrice) continue;

      seen.add(item.url);
      // Plati's search response carries the seller's full description, which
      // names the product type far more reliably than the title does.
      const type = classifyTypeWithDescription(title, item.description);
      (byType[type] ??= []).push({
        url: item.url,
        title: rawTitle,
        currentPrice,
        currency: 'RUB', // Plati prices in roubles (price_rur)
        // The seller's terms beat the title: listings advertised as WORLD often
        // say "не отправляется на данные регионы: россия" in the description.
        region: classifyRegionWithDescription(rawTitle, item.description),
        type,
      });
    }
  } catch (error) {
    console.error('Plati scraping failed:', error);
  }

  // Keep the 5 cheapest of each type so every section has something to show.
  return Object.values(byType).flatMap((offers) =>
    offers.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5)
  );
}
