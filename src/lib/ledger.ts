import type { Bill, ExchangeRates, Person } from "./types";
import { round2 } from "./currency";
import { computeBillEdges } from "./settlement";

/**
 * Calculate net balance for every person (in settlement currency).
 * Positive = owed money; Negative = owes money.
 *
 * Each bill is decomposed into directed obligations (see `computeBillEdges`
 * in settlement.ts):
 *   - every consumer owes the payer their share of the un-reimbursed burden
 *   - a claimer who is not the payer owes the payer the claimed amount
 *
 * Because per-bill obligations are rounded with the remainder absorbed by one
 * edge, each bill's books balance exactly and the global balances always sum
 * to zero — so greedy settlement can fully clear everyone with no residual.
 */
export function calculateNetBalances(
  bills: Bill[],
  persons: Person[],
  exchangeRates: ExchangeRates,
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const p of persons) {
    balances.set(p.id, 0);
  }

  for (const bill of bills) {
    const { edges } = computeBillEdges(bill, exchangeRates);
    for (const edge of edges) {
      balances.set(edge.toId, round2((balances.get(edge.toId) ?? 0) + edge.amount));
      balances.set(edge.fromId, round2((balances.get(edge.fromId) ?? 0) - edge.amount));
    }
  }

  return balances;
}
