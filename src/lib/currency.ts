import type { Currency, ExchangeRates } from "./types";

/**
 * Convert an amount from one currency to another using the exchange rate table.
 * Rates are stored as "units per 1 base currency". We convert via the base.
 */
export function convert(
  amount: number,
  from: Currency,
  to: Currency,
  exchangeRates: ExchangeRates,
): number {
  if (from === to) return round2(amount);
  const { rates } = exchangeRates;
  const fromRate = rates[from];
  const toRate = rates[to];
  if (!fromRate || fromRate <= 0 || !toRate || toRate <= 0) {
    return round2(amount);
  }
  // amount in `from` → base: amount / rates[from]
  const inBase = amount / fromRate;
  // base → `to`: inBase * rates[to]
  const result = inBase * toRate;
  return round2(result);
}

/** Convert any amount to the settlement currency (which is the exchange rate base). */
export function toSettlement(
  amount: number,
  from: Currency,
  exchangeRates: ExchangeRates,
): number {
  return convert(amount, from, exchangeRates.base, exchangeRates);
}

/** Round to 2 decimal places symmetrically for positive and negative values. */
export function round2(n: number): number {
  if (!Number.isFinite(n) || n === 0) return 0;
  const sign = n < 0 ? -1 : 1;
  const rounded = (sign * Math.round((Math.abs(n) + Number.EPSILON) * 100)) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Reasonable default exchange rates (base EUR). Editable in Settings. */
export const DEFAULT_EXCHANGE_RATES: ExchangeRates = {
  base: "EUR",
  rates: {
    EUR: 1,
    USD: 1.08,
    GBP: 0.85,
    CHF: 0.95,
    JPY: 160,
    CNY: 7.85,
    HKD: 8.45,
  },
};
