# SteamPricesRU - Aggregator MVP

SteamPricesRU is a price-comparison aggregator specifically tailored for the Russian market. It allows users to search for Steam games and compare prices across the official Steam Store (if available in the RU region) and third-party stores that sell Steam CD-keys and Gifts (such as Plati.market, GGSel, Kupikod and Steambuy).

## Tech Stack

*   **Framework:** Next.js 14 (App Router)
*   **Language:** TypeScript
*   **Styling:** Tailwind CSS + shadcn/ui
*   **Database ORM:** Prisma (v5)
*   **Database Engine:** PostgreSQL 16
*   **Scraping Strategy:** Lightweight `fetch`-based scrapers (JSON APIs / embedded data), run on demand at request time and cached
*   **Deployment:** Docker Compose on a Russian VPS — see [DEPLOY.md](./DEPLOY.md)

---

## Getting Started

Follow these instructions to get the project up and running on your local machine.

### 1. Prerequisites

Node.js (v18+ recommended), npm, and a local **PostgreSQL 16**. The project used
SQLite until it needed to deploy; production runs Postgres, and a dialect you
don't run locally is a dialect you find out about in production.

```bash
brew install postgresql@16 && brew services start postgresql@16   # macOS
```

### 2. Installation

Clone the repository and install the dependencies:

```bash
cd steam-aggregator
npm install
```

### 3. Database Setup

Create the role and database, then point `.env` at them. `.env` is **not** in
git (see `.env.example`) — these credentials are throwaway and only ever listen
on localhost:

```bash
psql -d postgres -c "CREATE ROLE steamprices WITH LOGIN PASSWORD 'steamprices' CREATEDB;"
psql -d postgres -c "CREATE DATABASE steamprices OWNER steamprices;"
cp .env.example .env    # the default DATABASE_URL already matches the above
```

Apply the schema:

```bash
npx prisma migrate deploy
```

The database starts empty and the pipeline below rebuilds it, so each checkout
starts from nothing. Nothing in it is precious except price history.

### 4. Seeding & Populating Data

The data pipeline has four steps, each exposed as an npm script:

```bash
npm run seed       # 1. Seed the store catalog (src/config/stores.json)
npm run discover   # 2. Add ~90 popular paid games from Steam (src/scripts/discover-games.ts)
npm run enrich     # 3. Backfill artwork, descriptions, RU availability/price & DLC names
npm run sync       # 4. Scrape live marketplaces and upsert offers
```

- **discover** pulls a curated list of popular game appIds and writes each game's
  canonical Steam name/slug. The list was generated from SteamSpy's
  most-played chart filtered to paid `type: "game"` entries (free-to-play titles
  are dropped — resellers have nothing to sell for them). To add more games,
  extend `POPULAR_APP_IDS` in `src/scripts/discover-games.ts`.
- **enrich** sets **RU availability and price from Steam's `cc=ru` storefront**
  rather than hardcoding it (most paid titles are no longer purchasable on Steam
  RU, so this is usually `false`). It also caches each game's **DLC names** from
  Steam's `dlc` list into `Game.dlcNames` — see *Filtering* below. That is one
  request per DLC (76 for Cities: Skylines alone), so it only runs for games that
  don't have a list yet; delete the column value to force a refresh.

### 5. Fetching Real Prices (Live Scrape)

Prices come from the scrapers driven by `sync`. They are plain `fetch` against
JSON APIs — no browser binary needed:

```bash
npm run sync   # scrape all live stores for every game
```

Offers are classified into three types — **KEY**, **GIFT**, and **ACCOUNT**
(shared/rented accounts, often the cheapest) — and the game page groups them into
separate sections.

#### Filtering (`src/lib/scraping/relevance.ts`)

Reseller titles are hostile input: emoji, SEO keyword stuffing, mixed
RU/EN, and add-ons priced like the base game. The rules that keep a section
honest, and why each exists:

- **Wrong game.** Titles must match on word boundaries ("Portal 2" ≠ "Grand
  Emprise 2: **Portals** Apart"), a title's number must stay next to its word
  ("Half-Life **2** + … + Portal" isn't Portal 2), and a short name buried behind
  real words is a different game ("Orpheus: Echo of **Hades**").
- **Named DLC.** Steam DLC are named after the base game with a suffix and never
  say "DLC" — "Cyberpunk 2077: Phantom Liberty", "Cities: Skylines - Campus
  Radio". No keyword can catch these, so we compare against **Steam's own DLC
  list** cached in `Game.dlcNames`. Listings that say the base game is bundled in
  ("+ ALL DLC", "GOTY") are kept.
- **Seller descriptions.** Where a store returns one (Plati does), it beats the
  title: it says outright "вы покупаете общий STEAM аккаунт" (an account, not a
  key) or reveals a non-Steam product ("данные от аккаунта Microsoft Store").
- **Not the game.** Currency, boosting, soundtracks, and cheat software.

These are heuristics over messy real-world text and are easy to regress while
chasing the next false positive, so every rule is pinned by a real listing in
`npm run test:relevance` (no test framework needed):

```bash
npm run test:relevance
```

> **Scraper status:** seven stores return live offers — Plati.market, Steambuy,
> Steampay, GGSel, **Kupikod**, **igm.gg** and **Zaka-Zaka**.
>
> How each is read, since none of it is documented anywhere:
>
> | Store | Source | Notes |
> |---|---|---|
> | Plati.market | JSON `search.ashx` | Includes the seller's full description — the only reliable way to tell a shared account from a key |
> | Steambuy | `window.initialCatalogData` in the page | Flags Steam-vs-GOG and game-vs-DLC itself |
> | Steampay | JSON `/api/search` | |
> | GGSel | `api.ggsel.com` Elastic query | |
> | Kupikod | JSON `/backend/api/games?name=` | **Carries the Steam appId**, so it matches exactly instead of guessing from titles |
> | igm.gg | RSC flight data in the page | No usable API; marks DLC itself |
> | Zaka-Zaka | Server-rendered HTML | Search is on the path: `/search/ask/{q}/activation/steam/` |
>
> Gabe Store sits behind Yandex SmartCaptcha and is left alone. The Western
> grey-market sites (G2A / Kinguin / Eneba / CDKeys …) remain catalogued but
> unscraped, which is why the US region shows no reseller prices.
>
> Expect gaps rather than wrong data: Kupikod's search omits games it actually
> sells (Hades has a live page it never returns), and Zaka-Zaka's ~1500-title
> catalogue rarely holds the AAA games we track. A missing offer is the
> acceptable failure; a wrong one isn't.

### 6. Keeping Data Fresh (Cron)

`npm run cron` starts a long-running scheduler (`src/scripts/cron.ts`, using
`node-cron`) that keeps the database current:

- **Price sync every 6 hours** — re-scrapes all live marketplaces for every game.
- **Catalog refresh daily at 03:00** — discovers new games and re-pulls Steam metadata.

```bash
npm run cron
# override schedules or run one sync immediately on start:
PRICE_CRON="0 */4 * * *" CATALOG_CRON="30 2 * * *" CRON_RUN_ON_START=true npm run cron
```

In production this runs as the `worker` container (see [DEPLOY.md](./DEPLOY.md)),
on a box that stays up. That is a deliberate reason the deploy target isn't
serverless: a full sync takes ~15 minutes and Vercel's Hobby tier kills a
function at 300s, so the same scheduler would have needed rewriting into batched,
platform-cron-triggered API routes. The on-demand refresh in `ensureFreshOffers`
(6h TTL, on page view) is the backstop and works with or without cron.

### 7. Running the Application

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
   populated behind Vercel or Cloudflare. **Neither exists locally nor on our
   own deployment**, which is a plain VPS behind nginx, so in practice step 2
   never fires today and every visitor falls through to the default until they
   use the switcher. Wiring it up for real means a GeoIP lookup in nginx — see
   "Region detection" in [DEPLOY.md](./DEPLOY.md).
3. The configured default (`RU`).

Regions are configured in **`src/config/regions.json`** — a plain data file. Each
entry maps a country to its display label/flag, the Steam storefront code
(`steamCc`), the display `currency`, and the list of `Store.name` values to
surface. Add a country by adding its ISO-3166 alpha-2 code:

```json
"PL": { "label": "Poland", "flag": "🇵🇱", "steamCc": "pl", "currency": { "code": "PLN", "symbol": "zł" }, "stores": ["Plati.market"] }
```

Countries with an empty `stores` array show the official Steam price for that
region but no reseller comparison.

### Store catalog & scrapers

The stores referenced by regions live in **`src/config/stores.json`** — the
master catalog (name, URL, and which scraper backs each). A store's `scraper`
field is either an id implemented in **`src/lib/scraping/registry.ts`** or
`null` ("pending" — catalogued and shown in the game page's *Price sources*
coverage, but with no live offers until a scraper is added). Seven are live —
`Plati.market`, `Steambuy`, `Steampay`, `GGSel`, `Kupikod`, `igm.gg` and
`Zaka-Zaka` (see the table above); the rest are pending (grey-market sites like
G2A / Kinguin / Eneba are bot-protected and need dedicated integrations).

To add a store: add it to `stores.json`, reference it from the relevant regions,
and — for live prices — implement its scraper and register it in `registry.ts`.

> UI code reads catalog metadata from `src/lib/stores.ts`, which is pure data
> and imports no scrapers — keeping the scraping code out of the client bundle.

### Currency

An offer stores the seller's own amount and `currency`, plus `priceRub` —
that amount normalised to RUB at write time (`src/lib/currency.ts`, rates cached
6h).

Two columns, because they answer different questions. Display has to show what
the seller actually charges; ranking has to compare stores against each other,
and `MIN(currentPrice)` across mixed currencies is meaningless. So **every
ranking reads `priceRub`, every display reads `currentPrice` + `currency`.**

Converted amounts are shown with a `≈` prefix; a price already in the visitor's
currency is shown exactly. An amount with no FX rate is skipped rather than
stored — a silent identity conversion is how prices quietly go wrong. The
official Steam price already arrives in the region's own currency from Steam.

---

## Project Structure

*   `prisma/schema.prisma`: Contains the database schema models (Game, Store, Offer, PriceHistory).
*   `src/app/page.tsx`: The homepage displaying the search bar and Hot Deals.
*   `src/app/games/page.tsx`: Browse all tracked games with their cheapest regional price.
*   `src/app/game/[slug]/page.tsx`: The game details page showing the price comparison table.
*   `src/app/api/`: Contains backend API routes (e.g., `/api/search`).
*   `src/config/regions.json`: Per-country store, currency, and Steam storefront configuration.
*   `src/config/stores.json`: Master reseller catalog (name, URL, backing scraper).
*   `src/lib/region.ts`: Resolves the visitor's region from header/cookie/default.
*   `src/lib/stores.ts`: Pure store-catalog metadata for UI code (imports no scrapers).
*   `src/lib/currency.ts`: RUB→local currency conversion for reseller prices.
*   `src/lib/scraping/`: One `fetch`-based scraper per store, plus the store→scraper `registry.ts`.
*   `src/scripts/`: Data pipeline — `seed`, `discover-games`, `enrich-games`, `sync-prices`, and the `cron` scheduler.

## Architecture Notes

*   **Search any game (on demand):** The search box queries Steam's `storesearch` endpoint, so you can look up *any* Steam game — not just pre-seeded ones. Search itself writes nothing to the DB; a game is created only when the user opens a result (`POST /api/games/resolve` → `ensureGame`), which keeps the tracked catalog free of search noise like demos and soundtracks. The game page then enriches metadata + scrapes live prices on first visit, caching offers for 6h (see `ensureEnriched` / `ensureFreshOffers`). Prices stream in via React Suspense so the page header renders instantly.
*   **All games page (`/games`):** Browse every tracked game with its cheapest reseller price in the visitor's region, plus a name filter and pagination.
*   **SEO & SSR:** Game detail pages are Next.js Server Components rendered on the server, so full HTML content is available to search engine bots.
*   **Scraping Constraints:** All scrapers are plain `fetch` against JSON APIs or embedded page data (no Playwright/proxies), which keeps them light enough to run inside a request. The same anti-bot caveat applies at scale — heavy production use would want caching/proxies.