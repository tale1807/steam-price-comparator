import { launchScraper, closeScraper } from './scraper';

interface ScrapedOffer {
  url: string;
  currentPrice: number;
  originalPrice?: number;
  discountPercent?: number;
  region: string;
  type: string;
}

export async function scrapePlati(searchQuery: string): Promise<ScrapedOffer[]> {
  const { browser, page } = await launchScraper();
  const results: ScrapedOffer[] = [];

  try {
    const encodedQuery = encodeURIComponent(searchQuery);
    const url = `https://plati.io/api/search.ashx?query=${encodedQuery}&response=json`;

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const content = await page.textContent('body');

    if (content) {
      const json = JSON.parse(content);

      if (json && json.items && Array.isArray(json.items)) {
        for (const item of json.items) {
           const title = (item.name_eng || item.name || "").toLowerCase();

           // Filter for relevance - only keep it if the title roughly matches the search query
           if (!title.includes(searchQuery.toLowerCase().split(' ')[0])) continue;

           // Determine Region
           let region = "RU";
           if (title.includes('global') || title.includes('row')) region = "GLOBAL";
           else if (title.includes('cis') || title.includes('снг')) region = "CIS";
           else if (title.includes('not ru') || title.includes('не для рф')) region = "CIS"; // Often CIS but not RU

           // Determine Type
           let type = "KEY";
           if (title.includes('gift') || title.includes('гифт')) type = "GIFT";
           else if (title.includes('account') || title.includes('аккаунт')) continue; // Skip accounts

           // Plati usually provides prices in RUR
           const currentPrice = item.price_rur;
           if (!currentPrice) continue;

           results.push({
             url: item.url,
             currentPrice,
             region,
             type
           });
        }
      }
    }
  } catch (error) {
     console.error("Plati scraping failed:", error);
  } finally {
     await closeScraper(browser);
  }

  // Sort by price and take top 5
  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5);
}
