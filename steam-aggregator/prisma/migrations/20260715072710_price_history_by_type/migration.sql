/*
  Warnings:

  - You are about to drop the column `price` on the `PriceHistory` table. All the data in the column will be lost.
  - Added the required column `priceRub` to the `PriceHistory` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_PriceHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "storeId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'KEY',
    "priceRub" REAL NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceHistory_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_PriceHistory" ("gameId", "id", "recordedAt", "storeId") SELECT "gameId", "id", "recordedAt", "storeId" FROM "PriceHistory";
DROP TABLE "PriceHistory";
ALTER TABLE "new_PriceHistory" RENAME TO "PriceHistory";
CREATE INDEX "PriceHistory_gameId_type_recordedAt_idx" ON "PriceHistory"("gameId", "type", "recordedAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
