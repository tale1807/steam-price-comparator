/**
 * Currency conversion for reseller prices.
 *
 * Reseller offers are stored in RUB (the resellers are RU-market and price in
 * rubles). For visitors in other regions we convert to their local currency
 * using live RUB-based FX rates, cached for 6 hours.
 */

export interface Rates {
  [code: string]: number; // 1 RUB -> this many units of `code`
}

const FALLBACK: Rates = { RUB: 1 };

export async function getRubRates(): Promise<Rates> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/RUB", {
      next: { revalidate: 21600 },
    });
    if (!res.ok) return FALLBACK;
    const json = await res.json();
    if (json?.result !== "success" || !json.rates) return FALLBACK;
    return json.rates as Rates;
  } catch {
    return FALLBACK;
  }
}

export interface Currency {
  code: string;
  symbol: string;
}

// Currencies shown without decimals (large denominations or no minor unit in use).
const WHOLE_UNIT = new Set(["RUB", "UAH", "KZT"]);

/**
 * Convert an RUB amount to a region's currency and format it for display.
 * Converted (non-RUB) values are prefixed with "≈" to signal an FX estimate.
 */
export function formatRegionalPrice(amountRub: number, currency: Currency, rates: Rates): string {
  if (currency.code === "RUB") {
    return `${Math.round(amountRub)} ${currency.symbol}`;
  }
  const rate = rates[currency.code];
  if (!rate) {
    // No rate available — fall back to the original RUB amount.
    return `${Math.round(amountRub)} ₽`;
  }
  const value = amountRub * rate;
  const shown = WHOLE_UNIT.has(currency.code)
    ? Math.round(value)
    : Math.round(value * 100) / 100;
  return `≈ ${shown} ${currency.symbol}`;
}
