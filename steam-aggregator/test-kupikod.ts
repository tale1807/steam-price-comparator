import { launchScraper, closeScraper } from './src/lib/scraping/scraper';

async function test() {
  const { browser, page } = await launchScraper();
  console.log("Navigating to Kupikod API intercept...");
  try {

    page.on('response', async (response) => {
      const url = response.url();
      if (url.includes('api') && url.includes('search')) {
          console.log("Intercepted API Call:", url);
          try {
             console.log(await response.json());
          } catch(e) {}
      }
    });

    await page.goto('https://steam.kupikod.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
    console.log("Page loaded");

    // Kupikod often uses a search icon or input directly
    await page.waitForTimeout(5000);
    const content = await page.content();
    console.log("Has search block?", content.includes('search'));

  } catch (e) {
    console.error(e);
  } finally {
    await closeScraper(browser);
  }
}
test();
