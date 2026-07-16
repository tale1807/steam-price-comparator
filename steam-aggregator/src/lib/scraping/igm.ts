import type { ScrapeContext, ScrapedOffer } from './registry';
import { isRelevant, isSteamListing, classifyRegion } from './relevance';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

interface IgmPrice {
  price?: number;
  region?: string;
  discount?: number;
  final_price?: number;
}

interface IgmDelivery {
  regions_price_list?: IgmPrice[];
}

interface IgmModification {
  price?: number;
  final_price?: number;
  discount?: number;
}

interface IgmCard {
  id?: number;
  type?: string;
  name?: string;
  slug?: string;
  default_delivery_type?: string; // 'gift' | 'key'
  gift?: IgmDelivery | null;
  key?: IgmDelivery | null;
  /** Used instead of gift/key for some cards — a single flat price, no regions. */
  modification?: IgmModification | null;
}

/**
 * igm.gg is a Next.js app with no public API — its catalogue arrives as React
 * Server Component flight data embedded in the page. Each chunk is pushed as
 * `self.__next_f.push([1,"…"])`, where the argument is valid JSON, so we let
 * JSON.parse do the unescaping rather than unescaping the HTML by hand.
 */
function flightPayload(html: string): string {
  const chunks: string[] = [];
  // [\s\S] rather than the `s` flag, and exec rather than matchAll: the ts-node
  // data scripts compile to an older target than the Next build does.
  const re = /self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1]);
      if (Array.isArray(parsed) && typeof parsed[1] === 'string') chunks.push(parsed[1]);
    } catch {
      /* not a data chunk */
    }
  }
  return chunks.join('');
}

/** Extract the JSON array that starts at `from` by balancing brackets. */
function sliceArray(s: string, from: number): unknown[] | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (c === '\\') {
      escaped = true;
      continue;
    }
    if (c === '"') inString = !inString;
    if (inString) continue;
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(s.slice(from, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function cards(html: string): IgmCard[] {
  const payload = flightPayload(html);
  const marker = '"cardsList":{"items":';
  const at = payload.indexOf(marker);
  if (at === -1) return [];
  const arr = sliceArray(payload, at + marker.length);
  return Array.isArray(arr) ? (arr as IgmCard[]) : [];
}

/**
 * What a normal buyer pays, checked against the store's own pages.
 *
 * `final_price` is only the real price when a discount is running — Cyberpunk
 * 2077 lists price 5339 / discount 47 / final_price 2839, and 2839 is what the
 * page shows "без подписки IGM". With no discount the two disagree and the page
 * sides with `price`: Portal 2 is price 505 / discount 0 / final_price 500, and
 * you pay 505.
 *
 * `final_price_with_base_subscription_discount` (485 / 2753) is deliberately
 * ignored — that price needs a paid IGM subscription, so quoting it in a
 * comparison would advertise a price most visitors can't get.
 */
function payablePrice(price?: number, discount?: number, finalPrice?: number): number | null {
  const value = discount && discount > 0 && finalPrice ? finalPrice : price;
  return typeof value === 'number' && value > 0 ? value : null;
}

/** RU price for a delivery method. */
function ruPrice(delivery: IgmDelivery | null | undefined): number | null {
  const ru = delivery?.regions_price_list?.find((p) => p.region === 'RU');
  if (!ru) return null;
  return payablePrice(ru.price, ru.discount, ru.final_price);
}

/**
 * igm.gg — Russian storefront selling Steam keys and gifts. Prices are RUB and
 * come per delivery method (`gift` / `key`), each with a per-region list.
 *
 * Their search is loose: `?search=portal 2` also returns Fatal Frame 2 and IL-2
 * (matching just the "2"), so the shared relevance rules do the real filtering.
 */
export async function scrapeIgm({ title, dlcNames, otherGameTitles }: ScrapeContext): Promise<ScrapedOffer[]> {
  const results: ScrapedOffer[] = [];
  try {
    const res = await fetch(`https://igm.gg/catalog?search=${encodeURIComponent(title)}`, {
      headers: { 'User-Agent': UA },
    });
    if (!res.ok) return [];

    for (const card of cards(await res.text())) {
      const name = (card.name || '').trim();
      // `type` is igm's own classification, and it marks add-ons outright
      // ("Cyberpunk 2077: Phantom Liberty" → type: "dlc"), which is better than
      // inferring it from the title.
      if (!name || !card.slug || card.type !== 'game') continue;
      if (!isSteamListing(name) || !isRelevant(name, title, dlcNames, otherGameTitles)) continue;

      const url = `https://igm.gg/game/${card.slug}`;
      const region = classifyRegion(name);
      let found = 0;

      // A card can offer both a gift and a key, each with a per-region list.
      for (const [type, delivery] of [
        ['GIFT', card.gift],
        ['KEY', card.key],
      ] as const) {
        const price = ruPrice(delivery);
        if (price == null) continue;
        results.push({ url, title: name, currentPrice: price, currency: 'RUB', region, type });
        found++;
      }

      // Otherwise the card carries a flat `modification` price, with
      // `default_delivery_type` naming what you get. Keyed off "no price found"
      // rather than "no gift/key object": Cyberpunk 2077 has a gift object that
      // simply carries no RU entry, and its only price lives here.
      const flat = payablePrice(
        card.modification?.price,
        card.modification?.discount,
        card.modification?.final_price
      );
      if (found === 0 && flat != null) {
        results.push({
          url,
          title: name,
          currentPrice: flat,
          currency: 'RUB',
          region,
          type: card.default_delivery_type === 'gift' ? 'GIFT' : 'KEY',
        });
      }
    }
  } catch (error) {
    console.error('igm.gg scraping failed:', error);
  }

  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5);
}
