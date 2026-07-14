import cron from 'node-cron';
import { prisma } from '../lib/db/prisma';
import { discoverGames } from './discover-games';
import { enrichGames } from './enrich-games';
import { syncAllPrices } from './sync-prices';

/**
 * Long-running scheduler that keeps the database fresh. Run it with `npm run cron`
 * on a machine that stays up (a small VPS/worker). Two jobs:
 *
 *   - Price sync every 6 hours: re-scrapes all live marketplaces for every game
 *     and upserts offers.
 *   - Catalog refresh daily at 03:00: discovers new games and re-pulls Steam
 *     metadata (artwork, RU availability/price).
 *
 * (For a serverless deploy, expose these as protected API routes and trigger
 * them with a platform cron such as Vercel Cron instead — but the Playwright
 * scrapers are heavy and better suited to a persistent worker.)
 */

const PRICE_SCHEDULE = process.env.PRICE_CRON ?? '0 */6 * * *';
const CATALOG_SCHEDULE = process.env.CATALOG_CRON ?? '0 3 * * *';

let running = false;

async function runPriceSync() {
  if (running) {
    console.log('[cron] a job is already running; skipping this tick.');
    return;
  }
  running = true;
  try {
    console.log(`[cron] price sync started ${new Date().toISOString()}`);
    await syncAllPrices();
  } catch (e) {
    console.error('[cron] price sync failed:', e);
  } finally {
    running = false;
  }
}

async function runCatalogRefresh() {
  if (running) {
    console.log('[cron] a job is already running; skipping catalog refresh.');
    return;
  }
  running = true;
  try {
    console.log(`[cron] catalog refresh started ${new Date().toISOString()}`);
    await discoverGames();
    await enrichGames();
  } catch (e) {
    console.error('[cron] catalog refresh failed:', e);
  } finally {
    running = false;
  }
}

cron.schedule(PRICE_SCHEDULE, runPriceSync);
cron.schedule(CATALOG_SCHEDULE, runCatalogRefresh);

console.log(`[cron] scheduler started.`);
console.log(`[cron]   price sync:      ${PRICE_SCHEDULE}`);
console.log(`[cron]   catalog refresh: ${CATALOG_SCHEDULE}`);
console.log('[cron] press Ctrl+C to stop.');

// Optionally run one price sync immediately on startup.
if (process.env.CRON_RUN_ON_START === 'true') {
  runPriceSync();
}

async function shutdown() {
  console.log('\n[cron] shutting down...');
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
