/**
 * GET /api/trips/[uuid] → fetch trip_data for a shared trip.
 *
 * Writes go through POST /api/trips/[uuid]/ops as atomic per-record
 * operations; this route is read-only and used by the client's polling sync.
 */
import { NextRequest, NextResponse } from "next/server";
import { getTrip } from "@/lib/db";
import { dbEnabled } from "@/lib/env";
import { uuidSchema } from "@/lib/schemas";

export const runtime = "nodejs";
// Disable static optimization for this dynamic route.
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ uuid: string }>;
}

export async function GET(_req: NextRequest, ctx: RouteContext) {
  if (!dbEnabled) {
    return NextResponse.json(
      { error: "Database backing is not enabled" },
      { status: 404 },
    );
  }
  const { uuid } = await ctx.params;
  if (!uuidSchema.safeParse(uuid).success) {
    return NextResponse.json({ error: "Invalid trip UUID" }, { status: 400 });
  }

  try {
    const trip = await getTrip(uuid);
    if (!trip) {
      return NextResponse.json({ error: "Trip not found" }, { status: 404 });
    }
    return NextResponse.json(trip.trip_data);
  } catch (err) {
    console.error(`[GET /api/trips/${uuid}] failed:`, err);
    return NextResponse.json(
      { error: "Failed to load trip" },
      { status: 500 },
    );
  }
}
