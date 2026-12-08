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
import { applyTripOps } from "@/lib/db";
import { dbEnabled } from "@/lib/env";
import { tripOpsSchema, uuidSchema } from "@/lib/schemas";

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
  if (!uuidSchema.safeParse(uuid).success) {
    return NextResponse.json({ error: "Invalid trip UUID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = tripOpsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid trip ops payload" },
      { status: 400 },
    );
  }

  try {
    const tripData = await applyTripOps(uuid, parsed.data);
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
