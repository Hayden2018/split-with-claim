-- Schema for split-with-claim shared trip sync.
CREATE SCHEMA IF NOT EXISTS swc;

-- Minimal table: one row per shared trip, keyed by UUID.
CREATE TABLE IF NOT EXISTS swc.trips (
  id        SERIAL PRIMARY KEY,
  uuid      UUID UNIQUE NOT NULL,
  trip_data JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trips_uuid ON swc.trips (uuid);
