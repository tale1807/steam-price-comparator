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

To populate the database with initial stores, sample games, and fake "Hot Deals" (for testing the UI), run the seed scripts:

```bash
# Seed initial stores and base game data
npx ts-node --compilerOptions '{"module":"CommonJS"}' src/scripts/seed.ts

# Seed fake hot deals for the homepage preview
npx ts-node --compilerOptions '{"module":"CommonJS"}' src/scripts/seed-deals.ts
```

### 5. Running the Application

Start the local development server:

```bash
npm run dev
```

Open your browser and navigate to http://localhost:3000

---

## Project Structure

*   `prisma/schema.prisma`: Contains the database schema models (Game, Store, Offer, PriceHistory).
*   `src/app/page.tsx`: The homepage displaying the search bar and Hot Deals.
*   `src/app/game/[slug]/page.tsx`: The game details page showing the price comparison table.
*   `src/app/api/`: Contains backend API routes (e.g., `/api/search`).
*   `src/lib/scraping/`: Contains the skeletal structure for the web scrapers (Playwright integration).
*   `src/scripts/`: Contains the database seeding scripts.

## Architecture Notes

*   **SEO & SSR:** Game detail pages are built as Next.js Server Components. They fetch data directly from the Prisma database on the server, ensuring full HTML content is rendered for search engine bots.
*   **Scraping Constraints:** The scraping logic is designed to operate without paid residential proxies. It utilizes Playwright in stealth mode to bypass basic protections and intercept API responses where possible (e.g., Plati search endpoints).