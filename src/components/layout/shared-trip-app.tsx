"use client";

/**
 * Client wrapper for a shared trip (/[uuid]).
 *
 * - Applies the server-fetched initialState to the Zustand store before paint
 *   (via useLayoutEffect) to avoid a stale-localStorage flash.
 * - Activates the debounced write + SSE sync hook.
 * - Renders the shared AppShell with sync mode enabled (Reset/Import disabled).
 */
import { useLayoutEffect } from "react";
import dynamic from "next/dynamic";
import { useTripStore } from "@/lib/store";
import { useTripSync } from "@/lib/use-trip-sync";
import type { TripState } from "@/lib/types";

// AppShell uses localStorage/OPFS — render client-side only to avoid SSR mismatch.
const AppShell = dynamic(
  () => import("@/components/layout/app-shell").then((m) => m.AppShell),
  { ssr: false },
);

interface SharedTripAppProps {
  uuid: string;
  initialState: TripState;
}

export function SharedTripApp({ uuid, initialState }: SharedTripAppProps) {
  const replaceAll = useTripStore((s) => s.replaceAll);

  // Apply server state before paint to avoid flashing stale localStorage data.
  useLayoutEffect(() => {
    replaceAll(initialState);
    // Intentionally only run once on mount — subsequent updates come via SSE.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Activate debounced write + polling sync for this trip (no-op when DB
  // backing is disabled — the hook short-circuits in that case).
  useTripSync(uuid);

  return <AppShell />;
}
