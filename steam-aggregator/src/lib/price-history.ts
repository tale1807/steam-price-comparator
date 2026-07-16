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
  /** Snapshots oldest-first, for drawing the trend. */
  series: { at: Date; priceRub: number }[];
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

  const byType = new Map<string, { at: Date; priceRub: number }[]>();
  for (const row of rows) {
    const bucket = byType.get(row.type);
    const point = { at: row.recordedAt, priceRub: row.priceRub };
    if (bucket) bucket.push(point);
    else byType.set(row.type, [point]);
  }

  const stats = new Map<string, PriceStats>();
  for (const [type, series] of Array.from(byType.entries())) {
    stats.set(type, statsOf(series));
  }
  return stats;
}

/** Reduce a series of snapshots (oldest-first) to its summary figures. */
function statsOf(series: { at: Date; priceRub: number }[]): PriceStats {
  const sorted = series.map((p) => p.priceRub).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const typicalRub =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return {
    lowestRub: sorted[0],
    typicalRub,
    samples: sorted.length,
    since: series[0].at, // rows come back oldest-first
    series,
  };
}

/**
 * Merge the stats of several types into one, for a page section that shows more
 * than one type together (keys and gifts are one "you own it" list). Snapshots
 * are pooled and the figures recomputed over the pool, so "typical"/"lowest"
 * describe the combined section rather than either type alone. Undefined inputs
 * (a type with no history yet) are skipped; returns undefined if none have any.
 */
export function combineStats(parts: (PriceStats | undefined)[]): PriceStats | undefined {
  const present = parts.filter((p): p is PriceStats => !!p);
  if (present.length <= 1) return present[0];
  const series = present
    .flatMap((p) => p.series)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  return statsOf(series);
}
