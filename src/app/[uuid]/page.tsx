/**
 * /{uuid} — Shared trip route.
 *
 * Server Component: fetches the trip from the database by UUID and passes
 * the initial state to the client-side SharedTripApp, which hydrates the
 * Zustand store and activates real-time sync.
 */
import { notFound, redirect } from "next/navigation";
import { getTrip } from "@/lib/db";
import { dbEnabled } from "@/lib/env";
import { SharedTripApp } from "@/components/layout/shared-trip-app";
import type { TripState } from "@/lib/types";

// Always dynamic — trips are user data, not statically generatable.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ uuid: string }>;
}

export default async function SharedTripPage({ params }: PageProps) {
  // If DB backing is disabled on this instance, shared links are unsupported —
  // bounce to the local-only home route.
  if (!dbEnabled) redirect("/");

  const { uuid } = await params;

  let trip: Awaited<ReturnType<typeof getTrip>>;
  try {
    trip = await getTrip(uuid);
  } catch (err) {
    console.error(`[/${uuid}] failed to load trip:`, err);
    notFound();
  }

  if (!trip) {
    notFound();
  }

  return (
    <SharedTripApp uuid={trip.uuid} initialState={trip.trip_data as TripState} />
  );
}
