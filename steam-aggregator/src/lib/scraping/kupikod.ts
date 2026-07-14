import type { ScrapeContext, ScrapedOffer } from './registry';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

interface KupikodGame {
  name?: string;
  slug?: string;
  /** Steam appId, as a string ("620"). */
  external_id?: string;
  /** Cheapest price per currency: rub, kzt, uah, try, ars, cis. */
  min_price?: Record<string, number | null>;
  min_old_price?: Record<string, number | null>;
  is_unbuyable?: boolean;
}

/**
 * Kupikod's `name` filter is a literal substring match on the stored name, not a
 * tokenised search — "Mafia: Definitive Edition" hits, "Mafia Definitive
 * Edition" returns nothing. So a trademark symbol inside the name silently
 * breaks the query: their record is "HELLDIVERS™ 2", and Steam's title of
 * "HELLDIVERS™ 2" only matches because the symbol is in the same place. Cutting
 * at the symbol ("HELLDIVERS") matches whatever follows it.
 */
function searchableTitle(title: string): string {
  return title.split(/[™®©]/)[0].trim() || title;
}

/**
 * Kupikod (steam.kupikod.com) sells Steam **gifts**: a bot adds you on Steam and
 * sends the game ("Способ получения: Steam Gift"). Its backend has a clean JSON
 * search — GET /backend/api/games?name=… — and, alone among the stores we
 * scrape, tags every entry with the Steam appId.
 *
 * So this one skips the title heuristics and matches on the appId. That matters:
 * a search for "Portal 2" returns two entries *both named* "Portal 2" — appId
 * 620 at 408₽, and an unrelated 659 at 73₽ that any title-based rule would
 * happily report as the cheapest price for Portal 2.
 *
 * (The catalogue previously listed Kupikod as retired after its public search
 * URL started 404ing. The backend API is alive.)
 *
 * Coverage caveat: this search doesn't return everything the store sells. Hades
 * has a live product page at /ru-ru/games/hades (appId 1145360, 579₽) that the
 * API never lists, so we report no Kupikod offer for it. The other endpoint the
 * site uses, /api/catalog/compat/gifts/games, lists all ~112k products but
 * carries no appId and ignores `name`, so it can't be matched against safely.
 * Missing an offer is the acceptable failure here; guessing the wrong one isn't.
 */
export async function scrapeKupikod({ title, steamAppId }: ScrapeContext): Promise<ScrapedOffer[]> {
  try {
    // Ask for the whole result set. Their `name` search matches substrings and
    // orders by newest, so an older game lands last: "rust" returns 109 hits
    // (Trust Issues, Pizza Crust, …) with Rust itself at index 108. Anything
    // less than the full set silently misses it.
    //
    // The cost is real — a one-word title pulls ~2MB and takes ~12s, brushing
    // the per-store timeout in `scrape-all`. Broad titles may therefore drop
    // Kupikod on a first page view and get it from the next `npm run sync`,
    // which has no timeout. Specific titles are cheap ("Portal 2" → 2 hits, 90KB).
    const res = await fetch(
      `https://steam.kupikod.com/backend/api/games?name=${encodeURIComponent(
        searchableTitle(title)
      )}&per_page=300`,
      { headers: { 'User-Agent': UA, Accept: 'application/json' } }
    );
    if (!res.ok) return [];

    const json = await res.json();
    const games: KupikodGame[] = Array.isArray(json?.data) ? json.data : [];

    const match = games.find((g) => g.external_id === String(steamAppId));
    if (!match?.slug || match.is_unbuyable) return [];

    // Offers are stored in RUB across every store, and Kupikod prices per currency.
    const price = match.min_price?.rub;
    if (!price || price <= 0) return [];

    const was = match.min_old_price?.rub;
    const discounted = typeof was === 'number' && was > price;

    return [
      {
        url: `https://steam.kupikod.com/ru-ru/games/${match.slug}`,
        title: match.name || title,
        currentPrice: price,
        originalPrice: discounted ? was : undefined,
        discountPercent: discounted ? Math.round((1 - price / was) * 100) : undefined,
        currency: 'RUB', // we read min_price.rub
        // Kupikod gifts to whichever region your Steam account is in; RU is the
        // storefront whose price we read here.
        region: 'RU',
        type: 'GIFT',
      },
    ];
  } catch (error) {
    console.error('Kupikod scraping failed:', error);
    return [];
  }
}
