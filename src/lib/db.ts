/**
 * Neon serverless Postgres client + typed query helpers for shared trips.
 *
 * All functions operate on the `swc.trips` table:
 *   (id SERIAL PK, uuid UUID UNIQUE, trip_data JSONB)
 */
import { neon } from "@neondatabase/serverless";
import type { TripState } from "./types";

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
  const s = sql();
  // Generate a fresh UUID v4.
  const uuid = crypto.randomUUID();
  await s`
    INSERT INTO swc.trips (uuid, trip_data)
    VALUES (${uuid}, ${JSON.stringify(tripData)}::jsonb)
  `;
  return { uuid };
}

/** Fetch a single trip by UUID. Returns null if not found. */
export async function getTrip(uuid: string): Promise<TripRow | null> {
  const s = sql();
  const rows = (await s`
    SELECT id, uuid::text AS uuid, trip_data
    FROM swc.trips
    WHERE uuid = ${uuid}::uuid
    LIMIT 1
  `) as TripRow[];
  return rows[0] ?? null;
}

/** Overwrite the trip_data for an existing trip (last-write-wins). */
export async function updateTrip(
  uuid: string,
  tripData: TripState,
): Promise<boolean> {
  const s = sql();
  const rows = (await s`
    UPDATE swc.trips
    SET trip_data = ${JSON.stringify(tripData)}::jsonb
    WHERE uuid = ${uuid}::uuid
    RETURNING id
  `) as { id: number }[];
  return rows.length > 0;
}
