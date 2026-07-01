"use client";

/**
 * useTripSync — real-time sync hook for shared trips (/[uuid]).
 *
 * Strategy (serverless-friendly):
 * 1. Polling: every POLL_MS, GET the full TripState from the server and apply
 *    it locally. This pulls in changes made by other participants.
 * 2. Atomic writes: whenever the local store changes, debounce briefly, diff
 *    the new state against the last synced snapshot, and POST only the
 *    changed/added/deleted records to /api/trips/[uuid]/ops. The server
 *    applies each record atomically (per-record last-write-wins), so two
 *    users editing different records never clobber each other.
 *
 * Receipt images are browser-local (OPFS) or public S3 URLs (when blob
 * storage is enabled). OPFS paths are stripped from outgoing records and
 * re-attached from the local store on incoming snapshots (the DB never
 * stores them). Public S3 URLs are synced through the DB so all
 * participants can see them.
 */
import { useEffect, useRef } from "react";
import { useTripStore } from "./store";
import { dbEnabled, blobEnabled } from "./env";
import type { Bill, Person, TripState } from "./types";

const POLL_MS = 10_000;
const DEBOUNCE_MS = 800;
const RETRY_MS = 5_000;

/**
 * Strip the receiptImage from a bill before syncing to the server.
 *
 * - OPFS mode (blobEnabled = false): receiptImage is a browser-local path
 *   that other clients cannot resolve — strip it so it never reaches the DB.
 * - S3 mode (blobEnabled = true): receiptImage is a public S3 URL that all
 *   clients can access — keep it so other participants can see the receipt.
 */
function stripReceiptImage(bill: Bill): Bill {
  if (blobEnabled) return bill; // S3 URL — safe to sync
  if (bill.receiptImage === undefined) return bill;
  const rest = { ...bill };
  delete rest.receiptImage;
  return rest;
}

interface TripOpsPayload {
  upsertPersons?: Person[];
  deletePersonIds?: string[];
  upsertBills?: Bill[];
  deleteBillIds?: string[];
  exchangeRates?: TripState["exchangeRates"];
}

/**
 * Diff `next` against `prev` and produce the minimal set of per-record ops.
 * Both snapshots are the client's own successive states, so a record present
 * in `prev` but missing from `next` is a genuine local deletion.
 */
function diffOps(prev: TripState, next: TripState): TripOpsPayload | null {
  const ops: TripOpsPayload = {};

  // ── Bills ──────────────────────────────────────────────────
  const prevBills = new Map(prev.bills.map((b) => [b.id, b]));
  const nextBillIds = new Set(next.bills.map((b) => b.id));
  const upsertBills: Bill[] = [];
  for (const b of next.bills) {
    const before = prevBills.get(b.id);
    const stripped = stripReceiptImage(b);
    if (
      !before ||
      JSON.stringify(stripReceiptImage(before)) !== JSON.stringify(stripped)
    ) {
      upsertBills.push(stripped);
    }
  }
  const deleteBillIds = [...prevBills.keys()].filter(
    (id) => !nextBillIds.has(id),
  );
  if (upsertBills.length) ops.upsertBills = upsertBills;
  if (deleteBillIds.length) ops.deleteBillIds = deleteBillIds;

  // ── Persons ────────────────────────────────────────────────
  const prevPersons = new Map(prev.persons.map((p) => [p.id, p]));
  const nextPersonIds = new Set(next.persons.map((p) => p.id));
  const upsertPersons: Person[] = [];
  for (const p of next.persons) {
    const before = prevPersons.get(p.id);
    if (!before || JSON.stringify(before) !== JSON.stringify(p)) {
      upsertPersons.push(p);
    }
  }
  const deletePersonIds = [...prevPersons.keys()].filter(
    (id) => !nextPersonIds.has(id),
  );
  if (upsertPersons.length) ops.upsertPersons = upsertPersons;
  if (deletePersonIds.length) ops.deletePersonIds = deletePersonIds;

  // ── Exchange rates ─────────────────────────────────────────
  if (
    JSON.stringify(prev.exchangeRates) !== JSON.stringify(next.exchangeRates)
  ) {
    ops.exchangeRates = next.exchangeRates;
  }

  const hasChanges =
    ops.upsertBills ||
    ops.deleteBillIds ||
    ops.upsertPersons ||
    ops.deletePersonIds ||
    ops.exchangeRates;
  return hasChanges ? ops : null;
}

/**
 * Overlay local changes made since `baseline` on top of an incoming server
 * snapshot. Records the local client added or edited (relative to baseline)
 * win; records it deleted are removed. Used so local edits that race an
 * in-flight write — or that failed to sync — are not lost when applying
 * server state.
 */
function overlayLocalPending(
  incoming: TripState,
  baseline: TripState,
  current: TripState,
): TripState {
  // ── Bills ──────────────────────────────────────────────────
  const resultBills = new Map(incoming.bills.map((b) => [b.id, b]));
  const baselineBills = new Map(baseline.bills.map((b) => [b.id, b]));
  const currentBillIds = new Set(current.bills.map((b) => b.id));
  for (const b of current.bills) {
    const base = baselineBills.get(b.id);
    if (
      !base ||
      JSON.stringify(stripReceiptImage(base)) !==
        JSON.stringify(stripReceiptImage(b))
    ) {
      resultBills.set(b.id, b); // local add/edit wins over server
    }
  }
  for (const id of baselineBills.keys()) {
    if (!currentBillIds.has(id)) resultBills.delete(id); // local delete
  }

  // ── Persons ────────────────────────────────────────────────
  const resultPersons = new Map(incoming.persons.map((p) => [p.id, p]));
  const baselinePersons = new Map(baseline.persons.map((p) => [p.id, p]));
  const currentPersonIds = new Set(current.persons.map((p) => p.id));
  for (const p of current.persons) {
    const base = baselinePersons.get(p.id);
    if (!base || JSON.stringify(base) !== JSON.stringify(p)) {
      resultPersons.set(p.id, p);
    }
  }
  for (const id of baselinePersons.keys()) {
    if (!currentPersonIds.has(id)) resultPersons.delete(id);
  }

  // ── Exchange rates ─────────────────────────────────────────
  const exchangeRates =
    JSON.stringify(baseline.exchangeRates) !==
    JSON.stringify(current.exchangeRates)
      ? current.exchangeRates
      : incoming.exchangeRates;

  return {
    persons: [...resultPersons.values()],
    bills: [...resultBills.values()],
    exchangeRates,
  };
}

/** A plain TripState snapshot of the current store (for diffing). */
function snapshot(): TripState {
  const s = useTripStore.getState();
  return { persons: s.persons, bills: s.bills, exchangeRates: s.exchangeRates };
}

export function useTripSync(uuid: string): void {
  // Last state we know the server has (post-write or post-poll). Diff source.
  const lastSyncedRef = useRef<TripState | null>(null);
  // Suppress write-back while we apply a server snapshot to the store.
  const applyingRemoteRef = useRef(false);
  // Number of in-flight ops requests (skip polling while > 0).
  const inFlightRef = useRef(0);
  // Debounce timer for outgoing writes.
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // No-op when DB backing is disabled — pure local mode, no network calls.
    if (!dbEnabled) return;

    let cancelled = false;

    /**
     * Apply an incoming server snapshot to the store.
     *
     * - OPFS mode: re-attaches each bill's browser-local receiptImage so it
     *   survives a remote overwrite.
     * - S3 mode: the server is the source of truth for public receipt URLs.
     * - If `baseline` is provided, any local edits made since that baseline
     *   (edits that raced an in-flight write, or edits not yet/failed to sync)
     *   are overlaid on top of the server snapshot so they are not lost.
     *   `lastSyncedRef` is set to the *server's* truth so those overlaid
     *   changes are detected and re-sent by the next flush.
     */
    const applyServerState = (incoming: TripState, baseline?: TripState) => {
      const localBills = new Map(
        useTripStore.getState().bills.map((b) => [b.id, b]),
      );
      // Build server state, preserving receiptImage as appropriate:
      // - OPFS mode: re-attach browser-local paths from the local store.
      // - S3 mode:   the server holds the public URL — trust it as-is.
      const serverState: TripState = {
        persons: incoming.persons,
        exchangeRates: incoming.exchangeRates,
        bills: incoming.bills.map((b) => {
          if (blobEnabled) return b; // server is source of truth
          const localImg = localBills.get(b.id)?.receiptImage;
          return localImg !== undefined ? { ...b, receiptImage: localImg } : b;
        }),
      };

      // Overlay local changes that diverged from `baseline` so they survive
      // being overwritten by a server snapshot that never saw them.
      const current = snapshot();
      const storeState = baseline
        ? overlayLocalPending(serverState, baseline, current)
        : serverState;

      applyingRemoteRef.current = true;
      useTripStore.getState().replaceAll(storeState);
      // Track server truth (not the overlaid store) so any pending local
      // changes are re-sent on the next flush.
      lastSyncedRef.current = serverState;
      queueMicrotask(() => {
        applyingRemoteRef.current = false;
      });

      // If local changes were overlaid, the store now diverges from the
      // server; schedule a flush to push them.
      if (
        baseline &&
        JSON.stringify(storeState) !== JSON.stringify(serverState)
      ) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => void flush(), DEBOUNCE_MS);
      }
    };

    // ── Polling ─────────────────────────────────────────────────
    const poll = async () => {
      // Skip while a write is in flight (its response carries fresher state).
      if (inFlightRef.current > 0) return;
      try {
        const res = await fetch(`/api/trips/${uuid}`);
        if (!res.ok || cancelled) return;
        const incoming = (await res.json()) as TripState;
        if (cancelled) return;
        // Apply server state, overlaying any un-synced local edits relative to
        // the last known server truth so they are preserved (and re-sent).
        applyServerState(incoming, lastSyncedRef.current ?? undefined);
      } catch (err) {
        console.error("[useTripSync] poll failed:", err);
      }
    };

    // Prime lastSynced and pull the latest immediately.
    lastSyncedRef.current = snapshot();
    void poll();
    const pollTimer = setInterval(() => void poll(), POLL_MS);

    // ── Atomic writes ───────────────────────────────────────────
    // Declared as a hoisted function so applyServerState (above) can schedule
    // it for re-flushing overlaid local changes.
    async function flush() {
      const next = snapshot();
      const prev = lastSyncedRef.current ?? next;
      const ops = diffOps(prev, next);
      if (!ops) return;

      inFlightRef.current += 1;
      try {
        const res = await fetch(`/api/trips/${uuid}/ops`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(ops),
        });
        if (res.ok) {
          const merged = (await res.json()) as TripState;
          // Apply server truth, overlaying any local edits made since `next`
          // (edits that raced this in-flight write) so they aren't lost.
          if (!cancelled) applyServerState(merged, next);
        } else {
          console.error("[useTripSync] ops POST returned", res.status);
          scheduleRetry();
        }
      } catch (err) {
        console.error("[useTripSync] ops POST failed:", err);
        // Leave lastSynced as-is (still server truth); the pending change stays
        // in the store and is retried below (and by the next poll).
        scheduleRetry();
      } finally {
        inFlightRef.current -= 1;
      }
    }

    // Re-attempt a failed flush after a delay so a transient error doesn't
    // leave the pending change unsynced until the user next edits.
    function scheduleRetry() {
      if (cancelled) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flush(), RETRY_MS);
    }

    const unsubscribe = useTripStore.subscribe(() => {
      if (applyingRemoteRef.current) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flush(), DEBOUNCE_MS);
    });

    // ── Cleanup ─────────────────────────────────────────────────
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      unsubscribe();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [uuid]);
}
