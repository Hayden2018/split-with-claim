// Domain types for the Business Trip Expense & Claim Splitter.
// Reflects the restructured limits model (mutually-exclusive daily/trip mode,
// per-category limits with default 0, per-person limit currency).

export const CATEGORIES = [
  "Meals",
  "Transport",
  "Accommodation",
  "Entertainment",
  "Miscellaneous",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "JPY"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Mutually exclusive scope at which a person's category limits apply. */
export type LimitMode = "daily" | "trip";

/**
 * Per-person corporate claim limit configuration.
 * - `limitMode`: whether categoryLimits apply per-day or across the whole trip.
 * - `categoryLimits`: per-category cap (in `limitCurrency`). Default 0 = no claim allowed for that category.
 * - `limitCurrency`: currency the limits are denominated in (per-person).
 */
export interface PersonLimits {
  limitMode: LimitMode;
  categoryLimits: Record<Category, number>;
  limitCurrency: Currency;
}

export interface Person {
  id: string;
  name: string;
  limits: PersonLimits;
}

export interface Consumer {
  personId: string;
  /** Absolute share of the bill amount. Sum of all consumers' shares must equal Bill.amount. */
  share: number;
}

export interface Bill {
  id: string;
  name: string;
  /** ISO 8601 date string (date-only, e.g. "2026-06-23"). */
  date: string;
  category: Category;
  amount: number;
  currency: Currency;
  /** OPFS path or URL to the uploaded receipt image. */
  receiptImage?: string;
  payerId: string;
  consumers: Consumer[];
  /** Optional — may be decided later by the optimizer or user. */
  claimerId?: string;
  isNamedReceipt: boolean;
  /** Locked = officially submitted. Optimizer cannot mutate when true. */
  claimStatus: boolean;
  /** Planned or actual reimbursed amount. Mutable when claimStatus is false. */
  claimedAmount?: number;
  claimedCurrency: Currency;
}

/** Exchange rates relative to a base currency. `rates[base] = 1`. */
export interface ExchangeRates {
  base: Currency;
  /** Map of currency → units per 1 base currency. */
  rates: Record<Currency, number>;
}

export interface TripSettings {
  settlementCurrency: Currency;
}

export interface TripState {
  persons: Person[];
  bills: Bill[];
  exchangeRates: ExchangeRates;
  settings: TripSettings;
}

export interface SettlementTransfer {
  fromId: string;
  toId: string;
  amount: number;
}

export interface Recommendation {
  billId: string;
  claimerId?: string;
  claimedAmount: number;
}
