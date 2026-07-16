-- Tie every price snapshot to the listing it came from.
--
-- A snapshot claims the game could have been bought for this much. The claim is
-- only as good as the classifier that decided the listing was the game, so the
-- link is what lets a later, better classifier re-judge it. Without it a
-- snapshot is a number that can never be checked — which is how "lowest 25 ₽"
-- outlived the mispriced gift it came from.

ALTER TABLE "PriceHistory" ADD COLUMN "offerId" TEXT;

-- Attribute the existing rows where the listing is unmistakable: same game,
-- same store, same type, same price to the kopeck. Rows with several candidates
-- are deliberately left null — picking one arbitrarily would invent the very
-- provenance this column exists to guarantee.
UPDATE "PriceHistory" h
SET "offerId" = (
  SELECT o.id FROM "Offer" o
  WHERE o."gameId" = h."gameId"
    AND o."storeId" = h."storeId"
    AND o.type = h.type
    AND abs(o."priceRub" - h."priceRub") < 0.01
)
WHERE (
  SELECT count(*) FROM "Offer" o
  WHERE o."gameId" = h."gameId"
    AND o."storeId" = h."storeId"
    AND o.type = h.type
    AND abs(o."priceRub" - h."priceRub") < 0.01
) = 1;

-- What could not be attributed cannot be defended. These are snapshots whose
-- price matches no listing we still hold, or matches too many to tell apart.
DELETE FROM "PriceHistory" WHERE "offerId" IS NULL;

ALTER TABLE "PriceHistory" ALTER COLUMN "offerId" SET NOT NULL;

CREATE INDEX "PriceHistory_offerId_idx" ON "PriceHistory"("offerId");

ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_offerId_fkey"
  FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
