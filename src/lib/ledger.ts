import type { Bill, Currency, ExchangeRates, Person } from "./types";
import { round2, toSettlement } from "./currency";

/**
 * Calculate net balance for every person (in settlement currency).
 * Positive = owed money; Negative = owes money.
 *
 * Corrected ledger formula (spec §3.2 had a dimensional bug):
 *   personalBurden = bill.amount - claimedAmount   (the un-reimbursed portion)
 *   balance[payer]   += bill.amount                 (payer fronted the full amount)
 *   balance[claimer] -= claimedAmount               (company reimburses claimer)
 *   balance[consumer] -= share * (personalBurden / bill.amount)
 *                       (each consumer owes their proportional share of the burden)
 *
 * All amounts are converted to the settlement currency before accumulation.
 */
export function calculateNetBalances(
  bills: Bill[],
  persons: Person[],
  settlementCurrency: Currency,
  exchangeRates: ExchangeRates,
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const p of persons) {
    balances.set(p.id, 0);
  }

  for (const bill of bills) {
    const amount = toSettlement(
      bill.amount,
      bill.currency,
      settlementCurrency,
      exchangeRates,
    );
    const claimedAmount = bill.claimedAmount
      ? toSettlement(
          bill.claimedAmount,
          bill.claimedCurrency,
          settlementCurrency,
          exchangeRates,
        )
      : 0;
    const personalBurden = round2(amount - claimedAmount);

    // Payer fronted the full amount.
    balances.set(
      bill.payerId,
      round2((balances.get(bill.payerId) ?? 0) + amount),
    );

    // Claimer is reimbursed by the company (reduces their net).
    if (claimedAmount > 0 && bill.claimerId) {
      balances.set(
        bill.claimerId,
        round2((balances.get(bill.claimerId) ?? 0) - claimedAmount),
      );
    }

    // Consumers owe their proportional share of the un-reimbursed burden.
    const burdenRatio = bill.amount > 0 ? personalBurden / amount : 0;
    for (const consumer of bill.consumers) {
      const consumerShareSettlement = toSettlement(
        consumer.share,
        bill.currency,
        settlementCurrency,
        exchangeRates,
      );
      const owed = round2(consumerShareSettlement * burdenRatio);
      balances.set(
        consumer.personId,
        round2((balances.get(consumer.personId) ?? 0) - owed),
      );
    }
  }

  return balances;
}
