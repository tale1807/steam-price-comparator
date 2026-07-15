import type { ScrapeContext, ScrapedOffer } from './registry';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * One buyable thing: a game on one platform, in one currency, for one region.
 * The platform is only in the slug — "terraria-steam-gl" vs
 * "terraria-xbox-oneseries-arg" vs "battlefield-2042-origin-gl".
 */
interface KupikodProduct {
  slug?: string;
  price?: number;
  old_price?: number;
  currency?: string;
  for_sale?: boolean;
  active?: boolean;
}

interface KupikodGame {
  name?: string;
  slug?: string;
  /** Steam appId, as a string ("620"). */
  external_id?: string;
  /**
   * Cheapest price per currency across EVERY product on the record — Xbox,
   * Origin and PlayStation included. Not the Steam price, and not read here.
   */
  min_price?: Record<string, number | null>;
  min_old_price?: Record<string, number | null>;
  is_unbuyable?: boolean;
  products?: KupikodProduct[];
}

/** Kupikod encodes the platform in the product slug, and nowhere else. */
const STEAM_SLUG_RE = /(^|-)steam(-|$)/;

/**
 * The cheapest Steam product a Russian buyer can actually pay for.
 *
 * We used to read `min_price.rub`, which is the minimum over all of a record's
 * products regardless of platform or whether they're for sale. On a Steam
 * price-comparison site that is simply the wrong number, and it was wrong in
 * both directions at once:
 *
 *   - Battlefield 2042 showed 711 ₽ — the Origin price. Kupikod's Steam price
 *     is 9903 ₽, so the site understated it 14x.
 *   - EA SPORTS FC 25 showed 25 ₽ against ~6700 elsewhere. That came from a
 *     Steam product flagged `for_sale: false`; the same appId's other record
 *     offers only Xbox products in roubles.
 *
 * Terraria was right at 129 ₽ purely because its Steam product happened to be
 * the cheapest of the bunch.
 */
function cheapestSteamRub(products: KupikodProduct[]): KupikodProduct | null {
  const buyable = products.filter(
    (p) =>
      p.currency === 'rub' &&
      p.for_sale === true &&
      p.active !== false &&
      typeof p.price === 'number' &&
      p.price > 0 &&
      STEAM_SLUG_RE.test(p.slug ?? '')
  );
  if (!buyable.length) return null;
  return buyable.reduce((best, p) => (p.price! < best.price! ? p : best));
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

    // One appId can appear on several records — EA SPORTS FC 25 has two, and
    // taking the first gave a 25 ₽ price while the other held the real one. The
    // products are what matter, so pool them.
    const matches = games.filter((g) => g.external_id === String(steamAppId) && !g.is_unbuyable);
    const named = matches.find((g) => g.slug);
    if (!named?.slug) return [];

    const product = cheapestSteamRub(matches.flatMap((g) => g.products ?? []));
    // No Steam product a Russian can buy. Saying nothing is right: the store
    // genuinely doesn't sell this game on Steam in roubles, and the prices it
    // does have are for Xbox or Origin.
    if (!product) return [];

    const price = product.price!;
    const was = product.old_price;
    const discounted = typeof was === 'number' && was > price;

    return [
      {
        url: `https://steam.kupikod.com/ru-ru/games/${named.slug}`,
        title: named.name || title,
        currentPrice: price,
        originalPrice: discounted ? was : undefined,
        discountPercent: discounted ? Math.round((1 - price / was) * 100) : undefined,
        currency: 'RUB', // the product's own rouble price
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
