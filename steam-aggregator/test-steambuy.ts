import { launchScraper, closeScraper } from './src/lib/scraping/scraper';

async function test() {
  const { browser, page } = await launchScraper();
  console.log("Navigating to Steambuy catalog...");
  try {
    const url = `https://steambuy.com/catalog/?q=cyberpunk`;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    console.log("Steambuy loaded. Title:", await page.title());

    // Look for product cards
    const products = await page.$$eval('.product-item', els => els.map(el => {
        const title = el.querySelector('.product-item__title')?.textContent?.trim();
        const price = el.querySelector('.product-item__cost')?.textContent?.trim();
        return { title, price };
    }));
    console.log("Found products on Steambuy:", products);
  } catch (e) {
    console.error(e);
  } finally {
    await closeScraper(browser);
  }
}
test();
