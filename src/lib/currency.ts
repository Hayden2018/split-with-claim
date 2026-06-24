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
  // amount in `from` → base: amount / rates[from]
  const inBase = amount / rates[from];
  // base → `to`: inBase * rates[to]
  const result = inBase * rates[to];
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

/** Round to 2 decimal places, avoiding floating-point noise. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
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
