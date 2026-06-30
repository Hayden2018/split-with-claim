/**
 * POST /api/trips
 * Creates a new shared trip from the provided trip_data.
 * Returns { uuid } on success.
 */
import { NextRequest, NextResponse } from "next/server";
import { createTrip } from "@/lib/db";
import { dbEnabled } from "@/lib/env";
import type { TripState } from "@/lib/types";

export async function POST(req: NextRequest) {
  if (!dbEnabled) {
    return NextResponse.json(
      { error: "Database backing is not enabled" },
      { status: 404 },
    );
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Minimal shape validation — full validation happens client-side on import.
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
    const { uuid } = await createTrip(tripData);
    return NextResponse.json({ uuid }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/trips] failed:", err);
    return NextResponse.json(
      { error: "Failed to create trip" },
      { status: 500 },
    );
  }
}
