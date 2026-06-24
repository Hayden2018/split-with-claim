/**
 * In-memory pub/sub bus for SSE-based real-time trip sync.
 *
 * When a PUT /api/trips/[uuid] writes new trip_data, it calls publish().
 * The SSE route handler subscribes to the same uuid and streams updates
 * to all connected clients.
 *
 * NOTE: This is single-instance only (works for `next start` / self-hosted).
 * For serverless multi-instance deployments, replace with Redis pub/sub
 * or switch the client to polling.
 */
import { EventEmitter } from "node:events";
import type { TripState } from "./types";

const emitter = new EventEmitter();
// Allow many concurrent subscribers per uuid without warnings.
emitter.setMaxListeners(0);

const eventFor = (uuid: string) => `trip:${uuid}`;

/** Broadcast new trip_data to all subscribers of the given uuid. */
export function publishTripUpdate(uuid: string, tripData: TripState): void {
  emitter.emit(eventFor(uuid), tripData);
}

/**
 * Subscribe to trip updates for a given uuid.
 * @returns an unsubscribe function.
 */
export function subscribeToTrip(
  uuid: string,
  cb: (tripData: TripState) => void,
): () => void {
  const eventName = eventFor(uuid);
  emitter.on(eventName, cb);
  return () => {
    emitter.off(eventName, cb);
  };
}
