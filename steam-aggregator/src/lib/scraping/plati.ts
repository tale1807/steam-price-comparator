import { launchScraper, closeScraper } from './scraper';

interface ScrapedOffer {
  url: string;
  title: string;
  currentPrice: number;
  originalPrice?: number;
  discountPercent?: number;
  region: string;
  type: string;
}

// Markers that mean the listing is NOT a Steam PC product. Plati mixes console
// and other-launcher keys into the same search results, which is how a "Buy"
// link could land on a PS5/Xbox/GOG page instead of a Steam one.
const NON_STEAM_MARKERS = [
  'xbox', 'ps3', 'ps4', 'ps5', 'playstation', 'psn', 'ps4/ps5', 'ps4|ps5',
  'gog', 'epic games', 'epic key', 'origin', 'uplay', 'ubisoft connect',
  'nintendo', 'switch', 'rockstar', 'ea app', 'battle.net', 'battlenet',
];

const ACCOUNT_MARKERS = ['account', 'аккаунт', 'акк ', 'rent', 'аренда', 'rental', 'оффлайн', 'offline activation'];
const GIFT_MARKERS = ['gift', 'гифт', 'подарок'];

function isSteam(title: string): boolean {
  return !NON_STEAM_MARKERS.some((m) => title.includes(m));
}

function classifyType(title: string): string {
  if (ACCOUNT_MARKERS.some((m) => title.includes(m))) return 'ACCOUNT';
  if (GIFT_MARKERS.some((m) => title.includes(m))) return 'GIFT';
  return 'KEY';
}

function classifyRegion(title: string): string {
  if (title.includes('global') || title.includes('row') || title.includes('worldwide')) return 'GLOBAL';
  if (title.includes('cis') || title.includes('снг')) return 'CIS';
  if (title.includes('not ru') || title.includes('не для рф')) return 'CIS';
  return 'RU';
}

async function fetchPlatiItems(page: any, query: string): Promise<any[]> {
  const url = `https://plati.io/api/search.ashx?query=${encodeURIComponent(query)}&response=json`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const content = await page.textContent('body');
  if (!content) return [];
  try {
    const json = JSON.parse(content);
    return Array.isArray(json?.items) ? json.items : [];
  } catch {
    return [];
  }
}

export async function scrapePlati(searchQuery: string): Promise<ScrapedOffer[]> {
  const { browser, page } = await launchScraper();
  const byType: Record<string, ScrapedOffer[]> = { KEY: [], GIFT: [], ACCOUNT: [] };

  try {
    const firstWord = searchQuery.toLowerCase().split(' ')[0];

    // Two passes: the plain title (mostly keys/gifts) and an account-focused
    // query, since account rentals rarely surface in the default search but are
    // often the cheapest option.
    const rawItems = [
      ...(await fetchPlatiItems(page, searchQuery)),
      ...(await fetchPlatiItems(page, `${searchQuery} аккаунт`)),
    ];

    const seen = new Set<string>();
    for (const item of rawItems) {
      const rawTitle = (item.name_eng || item.name || '').trim();
      const title = rawTitle.toLowerCase();

      if (!item.url || seen.has(item.url)) continue;
      if (!title.includes(firstWord)) continue; // relevance
      if (!isSteam(title)) continue;            // Steam PC only

      const currentPrice = item.price_rur;
      if (!currentPrice) continue;

      seen.add(item.url);
      const type = classifyType(title);
      (byType[type] ??= []).push({
        url: item.url,
        title: rawTitle,
        currentPrice,
        region: classifyRegion(title),
        type,
      });
    }
  } catch (error) {
    console.error('Plati scraping failed:', error);
  } finally {
    await closeScraper(browser);
  }

  // Keep the 5 cheapest of each type so every section (Keys/Gifts/Accounts)
  // has something to show instead of being crowded out by the cheapest type.
  return Object.values(byType).flatMap((offers) =>
    offers.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5)
  );
}
