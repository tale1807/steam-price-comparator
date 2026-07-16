import type { ScrapeContext, ScrapedOffer } from './registry';
import { isRelevant, isSteamListing, classifyType, classifyRegion } from './relevance';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * What GGSel itself says a listing is, read from `search_title` — the category
 * the seller filed it under, e.g. "Left 4 Dead 2 оффлайн аккаунты Steam" or
 * "Cyberpunk 2077 ключи и гифты GOG Ultimate Edition".
 *
 * This matters because the category and the listing title disagree, and the
 * category is right. GGSel files these under "оффлайн аккаунты Steam":
 *
 *     Left 4 Dead 2 Steam (GLOBAL)
 *     Left 4 Dead 2 | Steam | Global
 *     ・LEFT 4 DEAD 2・STEAM GLOBAL・
 *
 * Nothing in those titles says "account", so classifying from the title alone
 * put shared accounts in the Steam Keys section — as the cheapest offers, at
 * the top. No title heuristic can catch that; only the store's own taxonomy can.
 *
 * The category names the platform too ("ключи Steam" / "ключи Xbox" /
 * "ключи GOG"), which beats scanning the title for platform words.
 */
type Category = { type: 'ACCOUNT' | 'KEY_OR_GIFT'; steam: boolean } | { type: 'REJECT' } | null;

export function readCategory(searchTitle: string | undefined): Category {
  const s = (searchTitle || '').toLowerCase();
  if (!s) return null; // no category — fall back to the title heuristics

  // Not the game: in-game currency, add-ons, cosmetics.
  if (/валюта|currency/.test(s)) return { type: 'REJECT' };
  if (/\bdlc\b|дополнени/.test(s)) return { type: 'REJECT' };

  const steam = /\bsteam\b/.test(s);
  const otherPlatform = /xbox|playstation|\bps[45]\b|\bgog\b|epic|origin|uplay|nintendo|ios|android|discord/.test(s);
  if (!steam && otherPlatform) return { type: 'REJECT' };

  // "аренда аккаунтов" / "оффлайн аккаунты" / "аккаунты" — all shared access.
  if (/аккаунт/.test(s)) return { type: 'ACCOUNT', steam };
  if (/ключ|гифт|key|gift/.test(s)) return { type: 'KEY_OR_GIFT', steam };

  return null; // unrecognised ("Другое") — let the title decide
}

/**
 * GGSel (a Digiseller marketplace) searches via its Elasticsearch API:
 *   POST https://api.ggsel.com/elastic/goods/query
 *   { search_term, limit, ... } -> { data: { items: [{ name, url, price_wmr,
 *     search_title, ... }] } }
 * price_wmr is the RUB price; item.url is a catalog slug. `search_title` is the
 * seller's category — see `readCategory`, which is what keeps accounts out of
 * the keys section.
 */
export async function scrapeGgsel({
  title: searchQuery,
  dlcNames,
  otherGameTitles,
}: ScrapeContext): Promise<ScrapedOffer[]> {
  const byType: Record<string, ScrapedOffer[]> = { KEY: [], GIFT: [], ACCOUNT: [] };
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
    if (!res.ok) return [];
    const data: any = await res.json();

    for (const it of data?.data?.items ?? []) {
      if (it.is_active === false) continue;
      const title = (it.name || '').trim();
      if (!it.url || !title) continue;

      const category = readCategory(it.search_title);
      if (category?.type === 'REJECT') continue;
      // Category didn't confirm Steam, so fall back to reading the title.
      if (!category?.steam && !isSteamListing(title)) continue;
      if (!isRelevant(title, searchQuery, dlcNames, otherGameTitles)) continue;

      const price = Number(it.price_wmr);
      if (!price || Number.isNaN(price)) continue;

      // The category is authoritative for accounts; the title only decides
      // key-vs-gift, which the "ключи и гифты" category lumps together.
      const type = category?.type === 'ACCOUNT' ? 'ACCOUNT' : classifyType(title);

      (byType[type] ??= []).push({
        url: `https://ggsel.net/catalog/product/${it.url}`,
        title,
        currentPrice: price,
        currency: 'RUB', // GGSel prices in roubles (price_wmr)
        region: classifyRegion(title),
        type,
      });
    }
  } catch (error) {
    console.error('GGSel scraping failed:', error);
  }

  // Cap per type, not overall. A flat "10 cheapest" silently emptied the keys
  // section once accounts were classified correctly: accounts undercut keys, so
  // they filled every slot.
  return Object.values(byType).flatMap((offers) =>
    offers.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5)
  );
}
