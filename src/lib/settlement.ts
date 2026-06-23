import type { Person, SettlementTransfer } from "./types";
import { round2 } from "./currency";

/**
 * Translate final net balances into the minimum number of peer-to-peer
 * payout instructions (greedy settlement, spec §3.3).
 *
 * Debtors (balance < 0) and Creditors (balance > 0) are sorted descending
 * by absolute value. We match the largest debtor with the largest creditor,
 * transfer the min of the two, and repeat until settled.
 */
export function simplifyDebts(
  balances: Map<string, number>,
): SettlementTransfer[] {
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
    const transferAmount = round2(
      Math.min(Math.abs(debtor.balance), creditor.balance),
    );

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
