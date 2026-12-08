"use client";

import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type {
  Bill,
  Currency,
  ExchangeRates,
  Person,
  Recommendation,
  TripState,
} from "./types";
import { DEFAULT_EXCHANGE_RATES } from "./currency";
import { generateUUID } from "./utils";

const STORAGE_KEY = "trip_splitter_state";

/** Create a fresh PersonLimits with all categories defaulting to 0. */
export function defaultLimits(currency: Currency = "EUR"): Person["limits"] {
  return {
    limitMode: "daily",
    categoryLimits: {
      Meals: 0,
      Transport: 0,
      Accommodation: 0,
      Entertainment: 0,
      Miscellaneous: 0,
    },
    limitCurrency: currency,
  };
}

interface TripStore extends TripState {
  // Persons
  addPerson: (name: string, limits?: Person["limits"]) => Person;
  updatePerson: (id: string, patch: Partial<Person>) => void;
  removePerson: (id: string) => void;
  // Bills
  addBill: (bill: Omit<Bill, "id">, id?: string) => Bill;
  updateBill: (id: string, patch: Partial<Bill>) => void;
  removeBill: (id: string) => void;
  // Claims
  applyRecommendations: (recs: Recommendation[]) => void;
  toggleClaimStatus: (billId: string) => void;
  // Settings
  setExchangeRates: (rates: ExchangeRates) => void;
  // Utility
  resetAll: () => void;
  replaceAll: (state: TripState) => void;
}

const initialState: TripState = {
  persons: [],
  bills: [],
  exchangeRates: DEFAULT_EXCHANGE_RATES,
};

export const useTripStore = create<TripStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      // ── Persons ──────────────────────────────────────────────
      addPerson: (name, limits) => {
        const person: Person = {
          id: generateUUID(),
          name: name.trim(),
          limits: limits ?? defaultLimits(get().exchangeRates.base),
        };
        set((s) => ({ persons: [...s.persons, person] }));
        return person;
      },

      updatePerson: (id, patch) =>
        set((s) => ({
          persons: s.persons.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),

      removePerson: (id) =>
        set((s) => ({
          persons: s.persons.filter((p) => p.id !== id),
          // Also remove bills referencing this person.
          bills: s.bills.filter(
            (b) =>
              b.payerId !== id &&
              b.claimerId !== id &&
              !b.consumers.some((c) => c.personId === id),
          ),
        })),

      // ── Bills ────────────────────────────────────────────────
      addBill: (bill, id) => {
        const newBill: Bill = { ...bill, id: id ?? generateUUID() };
        set((s) => ({ bills: [...s.bills, newBill] }));
        return newBill;
      },

      updateBill: (id, patch) =>
        set((s) => ({
          bills: s.bills.map((b) => (b.id === id ? { ...b, ...patch } : b)),
        })),

      removeBill: (id) =>
        set((s) => ({ bills: s.bills.filter((b) => b.id !== id) })),

      // ── Claims ───────────────────────────────────────────────
      applyRecommendations: (recs) =>
        set((s) => ({
          bills: s.bills.map((b) => {
            const rec = recs.find((r) => r.billId === b.id);
            // CRITICAL: never touch claimStatus. Only update mutable bills.
            // Recommendations are calculated in the settlement currency, so
            // align claimedCurrency with exchangeRates.base when applying.
            if (!rec || b.claimStatus) return b;
            return {
              ...b,
              claimerId: rec.claimerId,
              claimedAmount: rec.claimedAmount,
              claimedCurrency: s.exchangeRates.base,
            };
          }),
        })),

      toggleClaimStatus: (billId) =>
        set((s) => ({
          bills: s.bills.map((b) =>
            b.id === billId ? { ...b, claimStatus: !b.claimStatus } : b,
          ),
        })),

      // ── Settings ─────────────────────────────────────────────
      setExchangeRates: (rates) => set({ exchangeRates: rates }),

      resetAll: () => set({ ...initialState }),

      replaceAll: (state) =>
        set({
          persons: state.persons,
          bills: state.bills,
          exchangeRates: state.exchangeRates,
        }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

/** Hook to check if the persisted store has hydrated from localStorage. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => useTripStore.persist.onFinishHydration(onStoreChange),
    () => useTripStore.persist.hasHydrated(),
    () => false,
  );
}
