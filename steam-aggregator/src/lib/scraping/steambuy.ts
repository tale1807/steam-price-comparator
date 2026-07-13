import { launchScraper, closeScraper } from './scraper';
import { isRelevant, isSteamListing } from './relevance';

interface ScrapedOffer {
  url: string;
  title: string;
  currentPrice: number;
  originalPrice?: number;
  discountPercent?: number;
  region: string;
  type: string;
}

export async function scrapeSteambuy(searchQuery: string): Promise<ScrapedOffer[]> {
  const { browser, page } = await launchScraper();
  const results: ScrapedOffer[] = [];

  try {
    const encodedQuery = encodeURIComponent(searchQuery);
    const url = `https://steambuy.com/catalog/?q=${encodedQuery}`;

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const items = await page.$$eval('.product-item', els => {
        return els.map(el => {
            const title = el.querySelector('.product-item__title')?.textContent?.trim() || "";
            const priceText = el.querySelector('.product-item__cost')?.textContent?.trim() || "";
            // The card itself is a <div>; the real link is the inner image/title anchor.
            const href = el.querySelector('a[href]')?.getAttribute('href') || "";
            return { title, priceText, href };
        });
    });

    for (const item of items) {
        if (!item.title || !item.priceText || item.priceText.includes('скоро')) continue; // Skip unavailable/coming soon

        const titleLower = item.title.toLowerCase();

        // Relevance: right game, Steam PC, not DLC/currency/wrong sequel.
        if (!isSteamListing(item.title)) continue;
        if (!isRelevant(item.title, searchQuery)) continue;

        let currentPrice = 0;
        let originalPrice = undefined;

        // Parse price text like "2669 р\n 999 р" or just "939 р"
        const numbers = item.priceText.replace(/р/g, '').trim().split(/\s+/).map(n => parseInt(n)).filter(n => !isNaN(n));

        if (numbers.length === 1) {
            currentPrice = numbers[0];
        } else if (numbers.length >= 2) {
            originalPrice = Math.max(...numbers);
            currentPrice = Math.min(...numbers);
        }

        if (currentPrice === 0) continue;

        // Steambuy primarily sells keys for RU/CIS.
        // We will default to RU KEY unless title says otherwise.
        let region = "RU";
        let type = "KEY";

        if (titleLower.includes('global') || titleLower.includes('row')) region = "GLOBAL";
        if (titleLower.includes('cis') || titleLower.includes('снг')) region = "CIS";
        if (titleLower.includes('gift') || titleLower.includes('гифт')) type = "GIFT";
        if (titleLower.includes('account') || titleLower.includes('аккаунт') || titleLower.includes('аренда')) type = "ACCOUNT";

        let discountPercent = undefined;
        if (originalPrice && originalPrice > currentPrice) {
            discountPercent = Math.round(((originalPrice - currentPrice) / originalPrice) * 100);
        }

        const fullUrl = item.href.startsWith('http') ? item.href : `https://steambuy.com${item.href}`;

        results.push({
            url: fullUrl,
            title: item.title,
            currentPrice,
            originalPrice,
            discountPercent,
            region,
            type
        });
    }

  } catch (error) {
     console.error("Steambuy scraping failed:", error);
  } finally {
     await closeScraper(browser);
  }

  // Sort by price and take top 5
  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5);
}
