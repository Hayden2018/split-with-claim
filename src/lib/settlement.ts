import type { Bill, Category, Currency, ExchangeRates, Person, SettlementTransfer } from "./types";
import { round2, toSettlement } from "./currency";

/**
 * A single directed obligation: `fromId` owes `toId` `amount`
 * (in the settlement currency).
 */
export interface SettlementEdge {
  fromId: string;
  toId: string;
  amount: number;
}

/** Per-bill row for the settlement summary table. */
export interface SettlementDetailRow {
  billId: string;
  billName: string;
  date: string;
  category: Category;
  /** Bill amount converted to the settlement currency. */
  amount: number;
  /** Bill amount in its original currency (for display). */
  originalAmount: number;
  originalCurrency: Currency;
  /** Person who fronted the bill. */
  payerId: string;
  /** Claimed amount in the settlement currency (0 if none). */
  claimedAmount: number;
  claimerId?: string;
  /** True if this bill moves money between any two people. */
  hasEffect: boolean;
  /** Directed obligations from this bill (self-loops removed). */
  edges: SettlementEdge[];
}

/**
 * Decompose a single bill into directed obligations (settlement currency):
 *
 *   - Every consumer owes the payer their proportional share of the
 *     un-reimbursed burden: `share * (burden / amount)`.
 *   - If the claimer is not the payer, the claimer owes the payer the
 *     claimed amount (the company reimbursed the claimer, who must pass
 *     it to the person who fronted the money).
 *
 * Consumer obligations are rounded to 2 decimals and the rounding remainder
 * is absorbed by the payer's own consumer edge (or the largest consumer edge
 * when the payer is not a consumer). This guarantees each bill's books balance
 * exactly (Σ owed to the payer == bill amount), which in turn guarantees the
 * global balances sum to zero and greedy settlement fully clears with no
 * residual — fixing the drift caused by independently rounding each consumer's
 * obligation (the previous `calculateNetBalances` behaviour).
 */
export function computeBillEdges(
  bill: Bill,
  exchangeRates: ExchangeRates,
): {
  amount: number;
  claimedAmount: number;
  burden: number;
  edges: SettlementEdge[];
  hasEffect: boolean;
} {
  const amount = toSettlement(bill.amount, bill.currency, exchangeRates);
  const claimedAmount = bill.claimedAmount
    ? toSettlement(bill.claimedAmount, bill.claimedCurrency, exchangeRates)
    : 0;
  const burden = round2(amount - claimedAmount);
  const ratio = amount > 0 ? burden / amount : 0;
  const payerId = bill.payerId;

  // Consumers owe the payer their proportional share of the burden.
  const edges: SettlementEdge[] = bill.consumers.map((c) => ({
    fromId: c.personId,
    toId: payerId,
    amount: round2(toSettlement(c.share, bill.currency, exchangeRates) * ratio),
  }));

  // Absorb the rounding remainder so Σ consumer edges == burden exactly.
  const sum = edges.reduce((acc, e) => acc + e.amount, 0);
  const remainder = round2(burden - sum);
  if (edges.length > 0 && Math.abs(remainder) > 0.0049) {
    // Prefer the payer's own consumer edge (an invisible self-loop); otherwise
    // adjust the consumer with the largest obligation.
    let idx = edges.findIndex((e) => e.fromId === payerId);
    if (idx === -1) {
      idx = edges.reduce(
        (best, e, i, arr) => (Math.abs(e.amount) > Math.abs(arr[best].amount) ? i : best),
        0,
      );
    }
    edges[idx].amount = round2(edges[idx].amount + remainder);
  }

  // The claimer (if not the payer) owes the payer the claimed amount.
  if (claimedAmount > 0 && bill.claimerId && bill.claimerId !== payerId) {
    edges.push({ fromId: bill.claimerId, toId: payerId, amount: claimedAmount });
  }

  // Drop self-loops and sub-cent edges.
  const effective = edges.filter((e) => e.fromId !== e.toId && Math.abs(e.amount) > 0.0049);

  return {
    amount,
    claimedAmount,
    burden,
    edges: effective,
    hasEffect: effective.length > 0,
  };
}

/**
 * Compute the per-bill settlement detail rows used by the summary table.
 * Bills with no effect (e.g. the payer also claims the whole expense) produce
 * rows with `hasEffect === false` and can be filtered out.
 */
export function computeSettlementDetails(
  bills: Bill[],
  exchangeRates: ExchangeRates,
): SettlementDetailRow[] {
  return bills.map((bill) => {
    const { amount, claimedAmount, edges, hasEffect } = computeBillEdges(bill, exchangeRates);
    return {
      billId: bill.id,
      billName: bill.name,
      date: bill.date,
      category: bill.category,
      amount,
      originalAmount: bill.amount,
      originalCurrency: bill.currency,
      payerId: bill.payerId,
      claimedAmount,
      claimerId: bill.claimerId,
      hasEffect,
      edges,
    };
  });
}

/**
 * Translate final net balances into the minimum number of peer-to-peer
 * payout instructions (greedy settlement, spec §3.3).
 *
 * Debtors (balance < 0) and Creditors (balance > 0) are sorted descending
 * by absolute value. We match the largest debtor with the largest creditor,
 * transfer the min of the two, and repeat until settled.
 */
export function simplifyDebts(balances: Map<string, number>): SettlementTransfer[] {
  // Build mutable debtor/creditor lists.
  type Entry = { id: string; balance: number };
  const debtors: Entry[] = [];
  const creditors: Entry[] = [];

  for (const [id, balance] of balances) {
    const rounded = round2(balance);
    if (rounded < -0.005) {
      debtors.push({ id, balance: rounded });
    } else if (rounded > 0.005) {
      creditors.push({ id, balance: rounded });
    }
  }

  debtors.sort((a, b) => a.balance - b.balance); // most negative first
  creditors.sort((a, b) => b.balance - a.balance); // most positive first

  const transfers: SettlementTransfer[] = [];
  let di = 0;
  let ci = 0;

  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di];
    const creditor = creditors[ci];
    const transferAmount = round2(Math.min(Math.abs(debtor.balance), creditor.balance));

    if (transferAmount > 0.005) {
      transfers.push({
        fromId: debtor.id,
        toId: creditor.id,
        amount: transferAmount,
      });
    }

    debtor.balance = round2(debtor.balance + transferAmount);
    creditor.balance = round2(creditor.balance - transferAmount);

    if (Math.abs(debtor.balance) < 0.005) di++;
    if (Math.abs(creditor.balance) < 0.005) ci++;
  }

  return transfers;
}

/** Format a settlement transfer as a human-readable string. */
export function formatTransfer(
  transfer: SettlementTransfer,
  persons: Person[],
  currency: string,
): string {
  const from = persons.find((p) => p.id === transfer.fromId)?.name ?? "Unknown";
  const to = persons.find((p) => p.id === transfer.toId)?.name ?? "Unknown";
  return `${from} owes ${to} ${transfer.amount.toFixed(2)} ${currency}`;
}
