/**
 * GET  /api/trips/[uuid]  → fetch trip_data for a shared trip.
 * PUT  /api/trips/[uuid]  → overwrite trip_data (last-write-wins), then
 *                           publish the update to the in-memory sync bus so
 *                           connected SSE clients receive it.
 */
import { NextRequest, NextResponse } from "next/server";
import { getTrip, updateTrip } from "@/lib/db";
import { publishTripUpdate } from "@/lib/sync-bus";
import type { TripState } from "@/lib/types";

// Always run on the Node.js runtime (sync-bus is in-memory).
export const runtime = "nodejs";
// Disable static optimization for this dynamic route.
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ uuid: string }>;
}

export async function GET(_req: NextRequest, ctx: RouteContext) {
  const { uuid } = await ctx.params;
  const trip = await getTrip(uuid);
  if (!trip) {
    return NextResponse.json({ error: "Trip not found" }, { status: 404 });
  }
  return NextResponse.json(trip.trip_data);
}

export async function PUT(req: NextRequest, ctx: RouteContext) {
  const { uuid } = await ctx.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const tripData = body as TripState;
  if (
    !tripData ||
    !Array.isArray(tripData.persons) ||
    !Array.isArray(tripData.bills) ||
    !tripData.exchangeRates
  ) {
    return NextResponse.json(
      { error: "tripData must have persons, bills, exchangeRates" },
      { status: 400 },
    );
  }

  try {
    const ok = await updateTrip(uuid, tripData);
    if (!ok) {
      return NextResponse.json({ error: "Trip not found" }, { status: 404 });
    }
    // Broadcast to any SSE listeners for this uuid.
    publishTripUpdate(uuid, tripData);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(`[PUT /api/trips/${uuid}] failed:`, err);
    return NextResponse.json(
      { error: "Failed to update trip" },
      { status: 500 },
    );
  }
}
