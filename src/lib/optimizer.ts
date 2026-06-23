import type {
  Bill,
  Category,
  Currency,
  ExchangeRates,
  Person,
  Recommendation,
} from "./types";
import { round2, toSettlement } from "./currency";

/**
 * Per-person, per-category remaining limit tracker.
 * All values are in the settlement currency for comparison.
 */
type LimitBuckets = Map<string, Map<Category, number>>;

function initBuckets(
  persons: Person[],
  settlementCurrency: Currency,
  exchangeRates: ExchangeRates,
): LimitBuckets {
  const buckets: LimitBuckets = new Map();
  for (const person of persons) {
    const catMap = new Map<Category, number>();
    for (const [cat, limit] of Object.entries(person.limits.categoryLimits)) {
      const converted = toSettlement(
        limit,
        person.limits.limitCurrency,
        settlementCurrency,
        exchangeRates,
      );
      catMap.set(cat as Category, converted);
    }
    buckets.set(person.id, catMap);
  }
  return buckets;
}

/**
 * Claim Recommendation Engine (spec §3.1).
 *
 * Assigns claimerId + claimedAmount to mutable bills to maximize reimbursement
 * while respecting per-category limits. Never modifies confirmed claims.
 *
 * - Groups bills by date if person uses "daily" mode, or single group for "trip" mode.
 * - Phase 1: Lock confirmed claims (deduct, skip) + named receipts (claimer = payer).
 * - Phase 2: Sort remaining bills descending by amount.
 * - Phase 3: Payer-first heuristic → delegate to highest-limit person.
 *
 * Returns recommendations only for bills that are mutable (claimStatus === false).
 */
export function generateRecommendations(
  bills: Bill[],
  persons: Person[],
  settlementCurrency: Currency,
  exchangeRates: ExchangeRates,
): Recommendation[] {
  const recommendations: Recommendation[] = [];
  const buckets = initBuckets(persons, settlementCurrency, exchangeRates);

  // Determine grouping: if ANY person uses "daily" mode, we group by date.
  // (Limits are per-person, so we track each person's buckets independently.
  //  For "trip" mode persons, the bucket persists across all days; for "daily"
  //  mode persons, we reset their buckets per day.)
  const hasDailyModePersons = persons.some(
    (p) => p.limits.limitMode === "daily",
  );

  // Sort bills by date ascending so daily resets happen in order.
  const sortedByDate = [...bills].sort((a, b) => a.date.localeCompare(b.date));

  // Track daily buckets for daily-mode persons: Map<date, Map<personId, Map<cat, limit>>>
  const dailyBucketsByDate = new Map<
    string,
    Map<string, Map<Category, number>>
  >();

  function getBucketsForPersonOnDate(
    person: Person,
    date: string,
  ): Map<Category, number> {
    if (person.limits.limitMode === "trip") {
      // Trip-mode: use the persistent bucket.
      return buckets.get(person.id)!;
    }
    // Daily-mode: get or create a per-date bucket.
    if (!dailyBucketsByDate.has(date)) {
      dailyBucketsByDate.set(date, new Map());
    }
    const dateBuckets = dailyBucketsByDate.get(date)!;
    if (!dateBuckets.has(person.id)) {
      const catMap = new Map<Category, number>();
      for (const [cat, limit] of Object.entries(person.limits.categoryLimits)) {
        const converted = toSettlement(
          limit,
          person.limits.limitCurrency,
          settlementCurrency,
          exchangeRates,
        );
        catMap.set(cat as Category, converted);
      }
      dateBuckets.set(person.id, catMap);
    }
    return dateBuckets.get(person.id)!;
  }

  function getRemainingForBill(
    person: Person,
    category: Category,
    date: string,
  ): number {
    const catMap = getBucketsForPersonOnDate(person, date);
    return catMap.get(category) ?? 0;
  }

  function deductForBill(
    person: Person,
    category: Category,
    date: string,
    amount: number,
  ): void {
    const catMap = getBucketsForPersonOnDate(person, date);
    const current = catMap.get(category) ?? 0;
    catMap.set(category, round2(current - amount));
  }

  function findHighestLimitPersonForBill(
    category: Category,
    date: string,
    excludeId?: string,
  ): Person | null {
    let best: Person | null = null;
    let bestRemaining = 0;
    for (const person of persons) {
      if (person.id === excludeId) continue;
      const remaining = getRemainingForBill(person, category, date);
      if (remaining > bestRemaining) {
        bestRemaining = remaining;
        best = person;
      }
    }
    return best;
  }

  // Convert a bill's amount to settlement currency for limit comparison.
  function billAmountInSettlement(bill: Bill): number {
    return toSettlement(
      bill.amount,
      bill.currency,
      settlementCurrency,
      exchangeRates,
    );
  }

  // ── Phase 1a: Lock confirmed claims ─────────────────────────
  for (const bill of sortedByDate) {
    if (!bill.claimStatus) continue;
    const claimed = bill.claimedAmount
      ? toSettlement(
          bill.claimedAmount,
          bill.claimedCurrency,
          settlementCurrency,
          exchangeRates,
        )
      : 0;
    const claimer = persons.find((p) => p.id === bill.claimerId);
    if (claimer && claimed > 0) {
      deductForBill(claimer, bill.category, bill.date, claimed);
    }
    // Confirmed claims are immutable — no recommendation generated.
  }

  // ── Phase 1b: Lock named receipts (claimer = payer) ─────────
  const namedReceiptBills = sortedByDate.filter(
    (b) => b.isNamedReceipt && !b.claimStatus,
  );
  for (const bill of namedReceiptBills) {
    const payer = persons.find((p) => p.id === bill.payerId);
    if (!payer) continue;
    const amountSettlement = billAmountInSettlement(bill);
    const remaining = getRemainingForBill(payer, bill.category, bill.date);
    const claimedAmount = round2(Math.min(amountSettlement, remaining));
    if (claimedAmount > 0) {
      deductForBill(payer, bill.category, bill.date, claimedAmount);
    }
    recommendations.push({
      billId: bill.id,
      claimerId: bill.payerId,
      claimedAmount,
    });
  }

  // ── Phase 2: Sort remaining unassigned bills desc by amount ─
  const remainingBills = sortedByDate.filter(
    (b) => !b.claimStatus && !b.isNamedReceipt,
  );
  remainingBills.sort((a, b) => b.amount - a.amount);

  // ── Phase 3: Greedy assignment loop ─────────────────────────
  for (const bill of remainingBills) {
    const amountSettlement = billAmountInSettlement(bill);
    const payer = persons.find((p) => p.id === bill.payerId);

    let assignedClaimerId: string | null = null;
    let assignedAmount = 0;

    // Step A: Payer-first heuristic.
    if (payer) {
      const payerRemaining = getRemainingForBill(
        payer,
        bill.category,
        bill.date,
      );
      if (payerRemaining > 0) {
        assignedClaimerId = payer.id;
        assignedAmount = round2(Math.min(amountSettlement, payerRemaining));
      }
    }

    // Step B: Delegated claiming — find person with highest remaining limit.
    if (!assignedClaimerId) {
      const delegate = findHighestLimitPersonForBill(
        bill.category,
        bill.date,
        payer?.id,
      );
      if (delegate) {
        const delegateRemaining = getRemainingForBill(
          delegate,
          bill.category,
          bill.date,
        );
        assignedClaimerId = delegate.id;
        assignedAmount = round2(Math.min(amountSettlement, delegateRemaining));
      }
    }

    if (assignedClaimerId) {
      const claimer = persons.find((p) => p.id === assignedClaimerId)!;
      deductForBill(claimer, bill.category, bill.date, assignedAmount);
      recommendations.push({
        billId: bill.id,
        claimerId: assignedClaimerId,
        claimedAmount: assignedAmount,
      });
    } else {
      // No one has remaining limit — recommend 0 claim, keep existing claimer.
      recommendations.push({
        billId: bill.id,
        claimerId: bill.claimerId,
        claimedAmount: 0,
      });
    }
  }

  // Suppress unused-var warning for hasDailyModePersons (documented behavior).
  void hasDailyModePersons;

  return recommendations;
}
