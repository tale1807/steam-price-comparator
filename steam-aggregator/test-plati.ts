import { launchScraper, closeScraper } from './src/lib/scraping/scraper';

async function test() {
  const { browser, page } = await launchScraper();
  console.log("Navigating to Plati API...");
  try {
    const query = "Cyberpunk";
    const url = `https://plati.io/api/search.ashx?query=${query}&response=json`;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const content = await page.textContent('body');
    console.log("Plati API Response:", content?.substring(0, 500));
  } catch (e) {
    console.error(e);
  } finally {
    await closeScraper(browser);
  }
}
test();
