import { chromium } from "playwright-extra";
import stealth from "puppeteer-extra-plugin-stealth";

// Use stealth plugin to bypass basic bot detections
chromium.use(stealth());

export async function launchScraper() {
  const browser = await chromium.launch({
    headless: true, // Use true in production, false for debugging
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-blink-features=AutomationControlled",
    ],
  });

  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    viewport: { width: 1920, height: 1080 },
  });

  const page = await context.newPage();

  // Randomize initial delay to avoid fingerprinting
  await new Promise(r => setTimeout(r, Math.random() * 2000));

  return { browser, page };
}

export async function closeScraper(browser: any) {
  if (browser) {
    await browser.close();
  }
}
