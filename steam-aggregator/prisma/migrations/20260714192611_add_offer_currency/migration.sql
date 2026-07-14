-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Offer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT,
    "currentPrice" REAL NOT NULL,
    "originalPrice" REAL,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "discountPercent" INTEGER,
    "priceRub" REAL NOT NULL DEFAULT 0,
    "region" TEXT NOT NULL DEFAULT 'RU',
    "type" TEXT NOT NULL DEFAULT 'KEY',
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "lastVerifiedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Offer_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Offer_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- Every existing offer was priced in RUB (the only currency the scrapers
-- produced until now), so the normalised column starts equal to the price.
-- Without this backfill they would all default to priceRub = 0 and sort as free.
INSERT INTO "new_Offer" ("currentPrice", "discountPercent", "gameId", "id", "isAvailable", "lastVerifiedAt", "originalPrice", "region", "storeId", "title", "type", "url", "currency", "priceRub") SELECT "currentPrice", "discountPercent", "gameId", "id", "isAvailable", "lastVerifiedAt", "originalPrice", "region", "storeId", "title", "type", "url", 'RUB', "currentPrice" FROM "Offer";
DROP TABLE "Offer";
ALTER TABLE "new_Offer" RENAME TO "Offer";
CREATE UNIQUE INDEX "Offer_url_key" ON "Offer"("url");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
