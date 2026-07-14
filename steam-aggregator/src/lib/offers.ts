import { toRub, type Rates } from './currency';
import type { ScrapedOffer } from './scraping/registry';

/**
 * The price columns for a scraped offer: the seller's own amount and currency,
 * plus the RUB normalisation used for ranking (see `Offer` in schema.prisma).
 *
 * Returns null when the amount can't be normalised — no FX rate for the seller's
 * currency. Such an offer must be skipped rather than stored, because a missing
 * `priceRub` defaults to 0 and would make it the cheapest offer on the site.
 *
 * Shared by both writers (`ensureFreshOffers` and `sync-prices`) so neither can
 * quietly forget to normalise.
 */
export function offerPriceFields(offer: ScrapedOffer, rates: Rates) {
  const priceRub = toRub(offer.currentPrice, offer.currency, rates);
  if (priceRub == null) return null;
  return {
    currentPrice: offer.currentPrice,
    originalPrice: offer.originalPrice,
    currency: offer.currency,
    discountPercent: offer.discountPercent,
    priceRub,
  };
}
