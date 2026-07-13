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

export async function scrapeKupikod(searchQuery: string): Promise<ScrapedOffer[]> {
  const { browser, page } = await launchScraper();
  const results: ScrapedOffer[] = [];

  try {
    let interceptedData: any = null;

    // Intercept Kupikod's internal Next.js/API calls for search
    page.on('response', async (response) => {
      const url = response.url();
      // Kupikod often calls an API endpoint or loads a Next.js _next/data JSON
      if ((url.includes('api') && url.includes('search')) || url.includes('_next/data')) {
          try {
             const json = await response.json();
             // Just capture everything that looks like it might contain products
             if (json && JSON.stringify(json).toLowerCase().includes(searchQuery.toLowerCase())) {
                 interceptedData = json;
             }
          } catch(e) {}
      }
    });

    const encodedQuery = encodeURIComponent(searchQuery);
    await page.goto(`https://steam.kupikod.com/ru/search?query=${encodedQuery}`, { waitUntil: 'networkidle', timeout: 30000 });

    // As a fallback, try to parse the DOM if intercepting didn't get what we need easily
    const items = await page.$$eval('a[href*="/product/"]', els => {
        return els.map(el => {
            const href = el.getAttribute('href') || "";
            // Very basic DOM parsing for Kupikod, assuming class structures
            const textContent = el.textContent || "";
            // Find price by looking for ₽ or ruble symbol
            const match = textContent.match(/(\d[\d\s]*)\s*[₽р]/);
            const price = match ? parseInt(match[1].replace(/\s/g, '')) : 0;
            return { href, textContent, price };
        });
    });

    for (const item of items) {
        if (item.price === 0) continue;

        const titleLower = item.textContent.toLowerCase();

        // Relevance check
        if (!titleLower.includes(searchQuery.toLowerCase().split(' ')[0])) continue;

        let region = "RU";
        let type = "GIFT"; // Kupikod is primarily gifts

        if (titleLower.includes('ключ') || titleLower.includes('key')) type = "KEY";
        if (titleLower.includes('global') || titleLower.includes('row')) region = "GLOBAL";
        if (titleLower.includes('cis') || titleLower.includes('снг')) region = "CIS";

        const fullUrl = item.href.startsWith('http') ? item.href : `https://steam.kupikod.com${item.href}`;

        results.push({
            url: fullUrl,
            title: item.textContent.trim().slice(0, 200),
            currentPrice: item.price,
            region,
            type
        });
    }

  } catch (error) {
     console.error("Kupikod scraping failed:", error);
  } finally {
     await closeScraper(browser);
  }

  // Sort by price and take top 5
  return results.sort((a, b) => a.currentPrice - b.currentPrice).slice(0, 5);
}
