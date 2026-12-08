import type { Bill, Category, ExchangeRates, Person } from "./types";
import { CATEGORIES } from "./types";
import { round2, toSettlement } from "./currency";

export type BudgetMode = "confirmed" | "planned";

export interface PersonBudget {
  personId: string;
  /** Per-category: { consumed, limit, remaining } in settlement currency. */
  categories: Record<
    Category,
    { consumed: number; limit: number; remaining: number }
  >;
  totalConsumed: number;
  totalLimit: number;
}

/**
 * Calculate per-person budget usage (consumed vs. limit) per category.
 *
 * - `mode === "confirmed"`: only count bills where claimStatus === true.
 * - `mode === "planned"`: count bills where claimedAmount is populated
 *   (includes both confirmed and optimizer-planned claims).
 * - Optional `date`: when provided, evaluates usage on that specific date
 *   (comparing against the per-day limit for daily-mode persons).
 *   When omitted, daily-mode limits are scaled by the number of distinct trip
 *   dates (min 1) so whole-trip consumption is compared against total allowance.
 */
export function calculateBudgetUsage(
  persons: Person[],
  bills: Bill[],
  exchangeRates: ExchangeRates,
  mode: BudgetMode,
  date?: string,
): PersonBudget[] {
  const relevantBills = date ? bills.filter((b) => b.date === date) : bills;
  const distinctTripDays = Math.max(
    1,
    new Set(bills.map((b) => b.date).filter(Boolean)).size,
  );

  return persons.map((person) => {
    const categories = {} as PersonBudget["categories"];
    let totalConsumed = 0;
    let totalLimit = 0;
    const limitMultiplier =
      !date && person.limits.limitMode === "daily" ? distinctTripDays : 1;

    for (const cat of CATEGORIES) {
      const baseLimit = toSettlement(
        person.limits.categoryLimits[cat] ?? 0,
        person.limits.limitCurrency,
        exchangeRates,
      );
      const limit = round2(baseLimit * limitMultiplier);

      let consumed = 0;
      for (const bill of relevantBills) {
        if (bill.claimerId !== person.id) continue;
        if (bill.category !== cat) continue;
        if (mode === "confirmed") {
          if (!bill.claimStatus) continue;
        } else {
          if (bill.claimedAmount == null) continue;
        }

        const claimedSettlement = toSettlement(
          bill.claimedAmount ?? 0,
          bill.claimedCurrency,
          exchangeRates,
        );
        consumed += claimedSettlement;
      }

      consumed = round2(consumed);
      const remaining = round2(limit - consumed);
      categories[cat] = { consumed, limit, remaining };
      totalConsumed = round2(totalConsumed + consumed);
      totalLimit = round2(totalLimit + limit);
    }

    return {
      personId: person.id,
      categories,
      totalConsumed,
      totalLimit,
    };
  });
}
