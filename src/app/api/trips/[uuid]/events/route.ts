/**
 * GET /api/trips/[uuid]/events  → Server-Sent Events stream.
 *
 * Subscribes to the in-memory sync bus for the given uuid and pushes
 * trip_data updates to the client. A keepalive comment is sent every 25s
 * to prevent proxy/load-balancer connection timeouts.
 *
 * NOTE: In-memory pub/sub works for single-instance deployments (next start).
 * For serverless/multi-instance, replace with Redis pub/sub or polling.
 */
import type { NextRequest } from "next/server";
import { subscribeToTrip } from "@/lib/sync-bus";
import type { TripState } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ uuid: string }>;
}

export async function GET(_req: NextRequest, ctx: RouteContext) {
  const { uuid } = await ctx.params;

  const encoder = new TextEncoder();

  let unsubscribe: (() => void) | null = null;
  let keepalive: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Send an initial hello so the client knows the stream is open.
      controller.enqueue(encoder.encode(": connected\n\n"));

      // Push trip updates to the client.
      unsubscribe = subscribeToTrip(uuid, (tripData: TripState) => {
        const payload = `data: ${JSON.stringify(tripData)}\n\n`;
        try {
          controller.enqueue(encoder.encode(payload));
        } catch {
          // Controller may be closed; ignore.
        }
      });

      // Keepalive ping every 25s to avoid proxy timeouts.
      keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          // Controller may be closed; ignore.
        }
      }, 25_000);
    },
    cancel() {
      // Called when the client disconnects.
      if (keepalive) clearInterval(keepalive);
      if (unsubscribe) unsubscribe();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
