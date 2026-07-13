# SteamPricesRU - Aggregator MVP

SteamPricesRU is a price-comparison aggregator specifically tailored for the Russian market. It allows users to search for Steam games and compare prices across the official Steam Store (if available in the RU region) and third-party stores that sell Steam CD-keys and Gifts (such as Plati.market, Kupikod, and Steambuy).

## Tech Stack

*   **Framework:** Next.js 14 (App Router)
*   **Language:** TypeScript
*   **Styling:** Tailwind CSS + shadcn/ui
*   **Database ORM:** Prisma (v5)
*   **Database Engine:** SQLite (for local MVP development)
*   **Scraping Strategy:** Node.js with Playwright (stealth mode)

---

## Getting Started

Follow these instructions to get the project up and running on your local machine.

### 1. Prerequisites

Make sure you have Node.js (v18+ recommended) and npm installed on your machine.

### 2. Installation

Clone the repository and install the dependencies:

```bash
cd steam-aggregator
npm install
```

### 3. Database Setup

This MVP uses a local SQLite database file named `dev.db`.

To apply the database schema, run the Prisma migration:

```bash
npx prisma migrate dev
```

### 4. Seeding Data

To populate the database with initial stores and sample games (with Steam cover art), run the seed script:

```bash
# Seed initial stores and base game data (includes cover images)
npx ts-node --compilerOptions '{"module":"CommonJS"}' src/scripts/seed.ts
```

Then enrich the seeded games from the Steam API. This backfills artwork and
descriptions, and — importantly — sets **RU availability and the RU price from
Steam's `cc=ru` storefront** rather than hardcoding it (most paid titles are no
longer purchasable on Steam RU, so this is usually `false`):

```bash
# Backfill artwork/descriptions + derive RU availability & price (requires network)
npx ts-node --compilerOptions '{"module":"CommonJS"}' src/scripts/enrich-games.ts

# (Optional) Seed fake hot deals if you don't want to run a live scrape
npx ts-node --compilerOptions '{"module":"CommonJS"}' src/scripts/seed-deals.ts
```

### 5. Fetching Real Prices (Live Scrape)

The price data comes from Playwright scrapers. First install the browser binary
(one-time), then run the sync script to pull live offers into the database:

```bash
# One-time: install the Chromium binary Playwright drives
npx playwright install chromium

# Scrape Plati.market + Steambuy for the seeded games and upsert offers
npx ts-node --compilerOptions '{"module":"CommonJS"}' src/scripts/sync-prices.ts
```

Offers are classified into three types — **KEY**, **GIFT**, and **ACCOUNT**
(shared/rented accounts, often the cheapest) — and the game page groups them into
separate sections. The Plati scraper filters out non-Steam listings (Xbox / PS /
GOG / Epic) so a "Buy" link always points at a Steam product.

> **Scraper status:** Plati.market and Steambuy return live offers. The Kupikod
> scraper currently targets a retired endpoint (`steam.kupikod.com/ru/search`,
> now 404) — the site has been rebuilt as a SPA and needs to be re-mapped before
> it returns results.

### 6. Running the Application

Start the local development server:

```bash
npm run dev
```

Open your browser and navigate to http://localhost:3000

---

## Regions

The app is region-aware. A visitor's country determines which reseller stores are
shown and which Steam storefront the official price comes from.

Detection order (`src/lib/region.ts`):

1. A manual override cookie set by the **region switcher** in the header.
2. The hosting/CDN geo header — `x-vercel-ip-country` or `cf-ipcountry` —
   populated automatically in production behind Vercel or Cloudflare. There is
   no such header locally, so use the switcher to test.
3. The configured default (`RU`).

Regions are configured in **`src/config/regions.json`** — a plain data file. Each
entry maps a country to its display label/flag, the Steam storefront code
(`steamCc`), and the list of `Store.name` values to surface. Add a country by
adding its ISO-3166 alpha-2 code:

```json
"PL": { "label": "Poland", "flag": "🇵🇱", "steamCc": "pl", "stores": ["Plati.market"] }
```

Countries with an empty `stores` array show the official Steam price for that
region but no reseller comparison.

---

## Project Structure

*   `prisma/schema.prisma`: Contains the database schema models (Game, Store, Offer, PriceHistory).
*   `src/app/page.tsx`: The homepage displaying the search bar and Hot Deals.
*   `src/app/game/[slug]/page.tsx`: The game details page showing the price comparison table.
*   `src/app/api/`: Contains backend API routes (e.g., `/api/search`).
*   `src/config/regions.json`: Per-country store + Steam storefront configuration.
*   `src/lib/region.ts`: Resolves the visitor's region from header/cookie/default.
*   `src/lib/scraping/`: Contains the skeletal structure for the web scrapers (Playwright integration).
*   `src/scripts/`: Contains the database seeding scripts.

## Architecture Notes

*   **SEO & SSR:** Game detail pages are built as Next.js Server Components. They fetch data directly from the Prisma database on the server, ensuring full HTML content is rendered for search engine bots.
*   **Scraping Constraints:** The scraping logic is designed to operate without paid residential proxies. It utilizes Playwright in stealth mode to bypass basic protections and intercept API responses where possible (e.g., Plati search endpoints).