import type { ScrapeContext, ScrapedOffer } from './registry';
import { isRelevant, isSteamListing, classifyRegion } from './relevance';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/** Digits out of "1 179 <i class="rouble">c</i>" — thin/regular spaces included. */
function parsePrice(fragment: string | undefined): number | null {
  if (!fragment) return null;
  const digits = fragment.replace(/[^\d]/g, '');
  if (!digits) return null;
  const value = Number(digits);
  return value > 0 ? value : null;
}

function pick(block: string, className: string): string | undefined {
  const m = block.match(new RegExp(`class="${className}">([\\s\\S]*?)</div>`));
  return m?.[1];
}

/**
 * Zaka-Zaka sells Steam **keys** ("лицензионный ключ Steam" — no gift or account
 * wording anywhere on a product page). Plain server-rendered HTML, no API.
 *
 * Search lives on the path, not the query string:
 * /search/ask/{query}/activation/steam/ — every `?q=`/`?search=` guess returns
 * the unfiltered catalogue page, which is what made this look unscrapable
 * before. The `activation/steam` segment is their own filter, so non-Steam
 * platforms are excluded server-side.
 *
 * Out-of-stock games are left out of search results by the store (Portal 2 is
 * "нет в наличии" and simply doesn't appear), so a listed price is a live one.
 * Prices default to roubles; the site's currency switcher needs a cookie we
 * don't send.
 *
 * Expect few hits: their catalogue is ~1500 mostly indie/older titles, so
 * searching for the AAA games we track usually returns only fuzzy noise
 * ("Rust" → Rustler, Rusty Rabbit) that the relevance rules drop.
 */
export async function scrapeZakaZaka({ title, dlcNames, otherGameTitles }: ScrapeContext): Promise<ScrapedOffer[]> {
  const results: ScrapedOffer[] = [];
  try {
    const res = await fetch(
      `https://zaka-zaka.com/search/ask/${encodeURIComponent(title)}/activation/steam/`,
      { headers: { 'User-Agent': UA } }
    );
    if (!res.ok) return [];

    const html = await res.text();
    const blockRe = /<a class="game-block"[\s\S]*?<\/a>/g;
    let m: RegExpExecArray | null;

    while ((m = blockRe.exec(html)) !== null) {
      const block = m[0];
      const href = block.match(/href="([^"]+)"/)?.[1];
      const name = pick(block, 'game-block-name')?.trim();
      if (!href || !name) continue;

      // Belt and braces — the URL already filters to Steam activation.
      if (!block.includes('<span class="steam">')) continue;
      if (!isSteamListing(name) || !isRelevant(name, title, dlcNames, otherGameTitles)) continue;

      const price = parsePrice(pick(block, 'game-block-price'));
      if (price == null) continue;

      // The card gives both "-57%" and the money saved ("-240"). Prefer the
      // latter for the original price: 179 + 240 = 419 exactly, where working
      // back from the rounded percentage lands on 416.
      const discount = parsePrice(pick(block, 'game-block-discount'));
      const saved = parsePrice(pick(block, 'game-block-discount-sum'));
      const hasDiscount = discount != null && discount > 0 && discount < 100;

      results.push({
        url: href.startsWith('http') ? href : `https://zaka-zaka.com${href}`,
        title: name,
        currentPrice: price,
        originalPrice: saved != null ? price + saved : undefined,
        discountPercent: hasDiscount ? discount : undefined,
        currency: 'RUB',
        region: classifyRegion(name),
        type: 'KEY',
      });
    }
  } catch (error) {
    console.error('Zaka-Zaka scraping failed:', error);
  }

  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5);
}
