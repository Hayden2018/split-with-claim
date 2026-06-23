import type { Bill, Category, Currency, ExchangeRates, Person } from "./types";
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
 *
 * Limits are converted from each person's limitCurrency to settlement currency.
 * Consumed amounts are the claimedAmount converted to settlement currency.
 */
export function calculateBudgetUsage(
  persons: Person[],
  bills: Bill[],
  settlementCurrency: Currency,
  exchangeRates: ExchangeRates,
  mode: BudgetMode,
): PersonBudget[] {
  return persons.map((person) => {
    const categories = {} as PersonBudget["categories"];
    let totalConsumed = 0;
    let totalLimit = 0;

    for (const cat of CATEGORIES) {
      const limit = toSettlement(
        person.limits.categoryLimits[cat] ?? 0,
        person.limits.limitCurrency,
        settlementCurrency,
        exchangeRates,
      );

      // Sum claimed amounts for this person + category.
      let consumed = 0;
      for (const bill of bills) {
        if (bill.claimerId !== person.id) continue;
        if (bill.category !== cat) continue;
        if (mode === "confirmed") {
          if (!bill.claimStatus) continue;
        } else {
          // planned: include any bill with a populated claimedAmount.
          if (bill.claimedAmount == null) continue;
        }

        const claimedSettlement = toSettlement(
          bill.claimedAmount ?? 0,
          bill.claimedCurrency,
          settlementCurrency,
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
