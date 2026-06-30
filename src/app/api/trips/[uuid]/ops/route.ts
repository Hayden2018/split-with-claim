/**
 * POST /api/trips/[uuid]/ops
 *
 * Applies atomic per-record operations (upsert/delete bills & persons, set
 * exchange rates) to a shared trip. Each op targets individual records by id,
 * so concurrent edits to different records never clobber one another.
 *
 * Returns the resulting full TripState so the client can reconcile.
 */
import { NextRequest, NextResponse } from "next/server";
import { applyTripOps, type TripOps } from "@/lib/db";
import { dbEnabled } from "@/lib/env";
import type { Bill, ExchangeRates, Person } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ uuid: string }>;
}

export async function POST(req: NextRequest, ctx: RouteContext) {
  if (!dbEnabled) {
    return NextResponse.json(
      { error: "Database backing is not enabled" },
      { status: 404 },
    );
  }
  const { uuid } = await ctx.params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const raw = (body ?? {}) as Record<string, unknown>;
  const ops: TripOps = {
    upsertBills: Array.isArray(raw.upsertBills)
      ? (raw.upsertBills as Bill[])
      : undefined,
    deleteBillIds: Array.isArray(raw.deleteBillIds)
      ? (raw.deleteBillIds as string[])
      : undefined,
    upsertPersons: Array.isArray(raw.upsertPersons)
      ? (raw.upsertPersons as Person[])
      : undefined,
    deletePersonIds: Array.isArray(raw.deletePersonIds)
      ? (raw.deletePersonIds as string[])
      : undefined,
    exchangeRates: raw.exchangeRates
      ? (raw.exchangeRates as ExchangeRates)
      : undefined,
  };

  try {
    const tripData = await applyTripOps(uuid, ops);
    if (!tripData) {
      return NextResponse.json({ error: "Trip not found" }, { status: 404 });
    }
    return NextResponse.json(tripData);
  } catch (err) {
    console.error(`[POST /api/trips/${uuid}/ops] failed:`, err);
    return NextResponse.json(
      { error: "Failed to apply ops" },
      { status: 500 },
    );
  }
}
