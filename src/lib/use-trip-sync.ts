"use client";

/**
 * useTripSync — real-time sync hook for shared trips (/[uuid]).
 *
 * Responsibilities:
 * 1. Debounced write: whenever the Zustand store changes, debounce 1000ms
 *    then PUT the full TripState to /api/trips/[uuid]. Receipt image paths
 *    are stripped before upload (images are browser-local via OPFS).
 * 2. SSE listener: subscribe to /api/trips/[uuid]/events and apply incoming
 *    trip_data via replaceAll().
 * 3. Loop prevention: ignore SSE payloads whose serialized content matches
 *    the last payload we wrote, so our own writes don't echo back and cause
 *    a redundant replaceAll.
 */
import { useEffect, useRef } from "react";
import { useTripStore } from "./store";
import type { Bill, TripState } from "./types";

const DEBOUNCE_MS = 1000;

/** Strip receiptImage paths from bills (images are browser-local, not synced). */
function stripReceiptImages(state: TripState): TripState {
  return {
    persons: state.persons,
    bills: state.bills.map((b) => {
      const rest = { ...b };
      delete rest.receiptImage;
      return rest as Bill;
    }),
    exchangeRates: state.exchangeRates,
  };
}

/** Stable serialized form for comparison (loop prevention). */
function serialize(state: TripState): string {
  return JSON.stringify(stripReceiptImages(state));
}

export function useTripSync(uuid: string): void {
  // The last payload we wrote to the server, serialized. Used to skip the
  // SSE echo of our own write.
  const lastWrittenRef = useRef<string | null>(null);
  // Whether we are currently applying a remote update (to suppress writing
  // it straight back to the server).
  const applyingRemoteRef = useRef(false);
  // Debounce timer.
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // ── SSE listener ────────────────────────────────────────────
    const es = new EventSource(`/api/trips/${uuid}/events`);

    es.onmessage = (ev) => {
      try {
        const incoming = JSON.parse(ev.data) as TripState;
        const incomingSer = serialize(incoming);

        // Skip our own echo.
        if (lastWrittenRef.current === incomingSer) return;

        // Apply remote update without triggering a write-back.
        applyingRemoteRef.current = true;
        useTripStore.getState().replaceAll(incoming);
        // Reset on next tick so the store subscription sees the flag.
        queueMicrotask(() => {
          applyingRemoteRef.current = false;
        });
      } catch (err) {
        console.error("[useTripSync] failed to parse SSE payload:", err);
      }
    };

    es.onerror = () => {
      // EventSource auto-reconnects; nothing to do here.
    };

    // ── Debounced write ─────────────────────────────────────────
    const unsubscribe = useTripStore.subscribe(() => {
      // Don't write back remote updates we just applied.
      if (applyingRemoteRef.current) return;

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(async () => {
        const payload = stripReceiptImages(useTripStore.getState());
        const ser = serialize(payload);
        lastWrittenRef.current = ser;
        try {
          await fetch(`/api/trips/${uuid}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        } catch (err) {
          console.error("[useTripSync] PUT failed:", err);
          // Allow a retry on next change.
          lastWrittenRef.current = null;
        }
      }, DEBOUNCE_MS);
    });

    // ── Cleanup ─────────────────────────────────────────────────
    return () => {
      es.close();
      unsubscribe();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [uuid]);
}
