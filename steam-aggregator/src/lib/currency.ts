/**
 * Currency conversion for reseller prices.
 *
 * Most resellers are RU-market and price in roubles, but not all — Yuplay quotes
 * EUR only. So an offer stores the seller's own amount + `currency`, plus
 * `priceRub` normalised at write time for ranking (see `Offer` in schema.prisma).
 * Display converts from the offer's currency to the visitor's.
 *
 * Rates are RUB-based and cached in-process for 6h. Deliberately plain `fetch`
 * with no Next-only options: the ts-node data scripts import this too, and they
 * don't have Next's type augmentation — `next: { revalidate }` here would break
 * `npm run sync` while `tsc` kept passing.
 */

export interface Rates {
  [code: string]: number; // 1 RUB -> this many units of `code`
}

const FALLBACK: Rates = { RUB: 1 };
const TTL_MS = 6 * 60 * 60 * 1000;

let cached: { at: number; rates: Rates } | null = null;

export async function getRubRates(): Promise<Rates> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.rates;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/RUB');
    if (!res.ok) return cached?.rates ?? FALLBACK;
    const json = await res.json();
    if (json?.result !== 'success' || !json.rates) return cached?.rates ?? FALLBACK;
    cached = { at: Date.now(), rates: json.rates as Rates };
    return cached.rates;
  } catch {
    return cached?.rates ?? FALLBACK;
  }
}

export interface Currency {
  code: string;
  symbol: string;
}

// Currencies shown without decimals (large denominations or no minor unit in use).
const WHOLE_UNIT = new Set(['RUB', 'UAH', 'KZT']);

/**
 * Convert between two currencies using RUB-based rates. Returns null when the
 * rate is unknown — callers must not silently treat an unconvertible amount as
 * if it were already in the target currency.
 */
export function convert(amount: number, from: string, to: string, rates: Rates): number | null {
  if (from === to) return amount;
  const fromRate = from === 'RUB' ? 1 : rates[from];
  const toRate = to === 'RUB' ? 1 : rates[to];
  if (!fromRate || !toRate) return null;
  return (amount / fromRate) * toRate;
}

/** Normalise an amount to RUB for storage/ranking. Null if not convertible. */
export function toRub(amount: number, from: string, rates: Rates): number | null {
  return convert(amount, from, 'RUB', rates);
}

function round(value: number, code: string): number {
  return WHOLE_UNIT.has(code) ? Math.round(value) : Math.round(value * 100) / 100;
}

/**
 * Format an offer's price for a region. Amounts we had to convert are prefixed
 * with "≈" to mark them as an FX estimate; a price already quoted in the
 * visitor's currency is shown exactly.
 */
export function formatPrice(
  amount: number,
  from: string,
  to: Currency,
  rates: Rates
): string {
  if (from === to.code) return `${round(amount, to.code)} ${to.symbol}`;

  const converted = convert(amount, from, to.code, rates);
  if (converted == null) {
    // No rate — show the seller's own currency rather than a wrong number.
    return `${round(amount, from)} ${from}`;
  }
  return `≈ ${round(converted, to.code)} ${to.symbol}`;
}
