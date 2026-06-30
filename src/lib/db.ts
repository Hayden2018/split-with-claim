/**
 * Neon serverless Postgres client + typed query helpers for shared trips.
 *
 * All functions operate on the `swc.trips` table:
 *   (id SERIAL PK, uuid UUID UNIQUE, trip_data JSONB)
 */
import { neon } from "@neondatabase/serverless";
import type { Bill, ExchangeRates, Person, TripState } from "./types";
import { dbEnabled } from "./env";

/** Error thrown when a DB function is called while DB backing is disabled. */
export class DBDisabledError extends Error {
  constructor() {
    super("Database backing is disabled (NEXT_PUBLIC_DB_ENABLED != true)");
    this.name = "DBDisabledError";
  }
}

/** Lazily-initialized Neon SQL tagged-template client. */
let _sql: ReturnType<typeof neon> | null = null;
function sql() {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _sql = neon(url);
  }
  return _sql;
}

/** Row shape returned by SELECT on swc.trips. */
export interface TripRow {
  id: number;
  uuid: string;
  trip_data: TripState;
}

/**
 * Insert a new shared trip and return its UUID.
 * `tripData` is stored as-is in the JSONB column.
 */
export async function createTrip(
  tripData: TripState,
): Promise<{ uuid: string }> {
  if (!dbEnabled) throw new DBDisabledError();
  const s = sql();
  // Generate a fresh UUID v4.
  const uuid = crypto.randomUUID();
  await s`
    INSERT INTO swc.trips (uuid, trip_data)
    VALUES (${uuid}, ${JSON.stringify(tripData)}::jsonb)
  `;
  return { uuid };
}

/** Fetch a single trip by UUID. Returns null if not found or DB disabled. */
export async function getTrip(uuid: string): Promise<TripRow | null> {
  if (!dbEnabled) return null;
  const s = sql();
  const rows = (await s`
    SELECT id, uuid::text AS uuid, trip_data
    FROM swc.trips
    WHERE uuid = ${uuid}::uuid
    LIMIT 1
  `) as TripRow[];
  return rows[0] ?? null;
}

/**
 * Atomic per-record operations applied to a trip's JSONB document.
 * Each op type targets individual records by `id` so concurrent edits to
 * different records never clobber one another (per-record last-write-wins).
 */
export interface TripOps {
  upsertPersons?: Person[];
  deletePersonIds?: string[];
  upsertBills?: Bill[];
  deleteBillIds?: string[];
  exchangeRates?: ExchangeRates;
}

/**
 * Apply per-record operations to a trip in a single atomic transaction.
 *
 * Each statement rebuilds the relevant JSONB array in place under the row
 * lock Postgres takes for the UPDATE, so concurrent ops (even from different
 * serverless instances) serialize safely without a version column.
 *
 * Returns the resulting full TripState, or null if the trip does not exist.
 */
export async function applyTripOps(
  uuid: string,
  ops: TripOps,
): Promise<TripState | null> {
  if (!dbEnabled) throw new DBDisabledError();
  const s = sql();

  // Build the ordered list of statements for this transaction.
  const statements = [];

  const upsertBills = ops.upsertBills ?? [];
  const deleteBillIds = ops.deleteBillIds ?? [];
  if (upsertBills.length > 0 || deleteBillIds.length > 0) {
    // Ids to remove before re-appending the upserts (upsert ids ∪ delete ids).
    const removeIds = [...new Set([...upsertBills.map((b) => b.id), ...deleteBillIds])];
    statements.push(s`
      UPDATE swc.trips
      SET trip_data = jsonb_set(
        trip_data,
        '{bills}',
        (
          SELECT coalesce(jsonb_agg(e), '[]'::jsonb)
          FROM jsonb_array_elements(trip_data -> 'bills') AS e
          WHERE NOT (e ->> 'id' = ANY(${removeIds}))
        ) || ${JSON.stringify(upsertBills)}::jsonb
      )
      WHERE uuid = ${uuid}::uuid
    `);
  }

  const upsertPersons = ops.upsertPersons ?? [];
  const deletePersonIds = ops.deletePersonIds ?? [];
  if (upsertPersons.length > 0 || deletePersonIds.length > 0) {
    const removeIds = [...new Set([...upsertPersons.map((p) => p.id), ...deletePersonIds])];
    statements.push(s`
      UPDATE swc.trips
      SET trip_data = jsonb_set(
        trip_data,
        '{persons}',
        (
          SELECT coalesce(jsonb_agg(e), '[]'::jsonb)
          FROM jsonb_array_elements(trip_data -> 'persons') AS e
          WHERE NOT (e ->> 'id' = ANY(${removeIds}))
        ) || ${JSON.stringify(upsertPersons)}::jsonb
      )
      WHERE uuid = ${uuid}::uuid
    `);
  }

  if (ops.exchangeRates) {
    statements.push(s`
      UPDATE swc.trips
      SET trip_data = jsonb_set(
        trip_data,
        '{exchangeRates}',
        ${JSON.stringify(ops.exchangeRates)}::jsonb
      )
      WHERE uuid = ${uuid}::uuid
    `);
  }

  if (statements.length > 0) {
    await s.transaction(statements);
  }

  const trip = await getTrip(uuid);
  return trip ? trip.trip_data : null;
}
