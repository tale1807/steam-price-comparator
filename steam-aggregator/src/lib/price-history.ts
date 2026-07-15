import { prisma } from './db/prisma';

export interface PriceStats {
  /** Cheapest we have ever recorded, in RUB. */
  lowestRub: number;
  /** Median of the snapshots — the "normal" price, resistant to one-off spikes. */
  typicalRub: number;
  /** How many snapshots this is based on. */
  samples: number;
  /** Oldest snapshot we hold. */
  since: Date;
}

/**
 * Price stats per offer type for a game.
 *
 * The point is to answer "is this price any good?", which needs history — the
 * current price alone can't tell you. Median rather than mean: a single seller
 * briefly listing at 10x shouldn't move the "normal" price.
 *
 * Keyed by type because the sections are: a rental series and a key series
 * describe different products and must not be averaged together.
 */
export async function getPriceStats(gameId: string): Promise<Map<string, PriceStats>> {
  const rows = await prisma.priceHistory.findMany({
    where: { gameId },
    select: { type: true, priceRub: true, recordedAt: true },
    orderBy: { recordedAt: 'asc' },
  });

  const byType = new Map<string, { prices: number[]; since: Date }>();
  for (const row of rows) {
    const bucket = byType.get(row.type);
    if (bucket) bucket.prices.push(row.priceRub);
    else byType.set(row.type, { prices: [row.priceRub], since: row.recordedAt });
  }

  const stats = new Map<string, PriceStats>();
  for (const [type, { prices, since }] of Array.from(byType.entries())) {
    const sorted = prices.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const typicalRub =
      sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    stats.set(type, { lowestRub: sorted[0], typicalRub, samples: sorted.length, since });
  }
  return stats;
}
