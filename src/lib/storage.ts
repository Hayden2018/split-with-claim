/**
 * Unified receipt-image storage facade.
 *
 * Branches between two backends based on the NEXT_PUBLIC_BLOB_ENABLED flag:
 *
 *  - Blob OFF (default): delegates to OPFS (`opfs.ts`). Receipts are
 *    browser-local; paths like `/receipts/{billId}.{ext}` are stored on the
 *    Bill and never leave the device.
 *
 *  - Blob ON: uploads to AWS S3 via a presigned URL issued by the
 *    `/api/uploads` Route Handler. The browser PUTs the file directly to S3
 *    (the server never receives the file body). The returned public object
 *    URL is stored on the Bill; `getReceiptURL` is a passthrough on this
 *    path.
 *
 * The exported signatures match `opfs.ts` so callers (`bill-form.tsx`,
 * `bills-view.tsx`) need only change their import source.
 */
import { blobEnabled } from "./env";
import * as opfs from "./opfs";

/** Maximum upload size accepted by the S3 path (10 MB). */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/**
 * Save a receipt image and return a path/URL string to store on the Bill.
 *
 * - Blob OFF: saves to OPFS, returns an OPFS path (or null if unavailable).
 * - Blob ON (client): requests a presigned PUT URL from /api/uploads, then
 *   uploads the file directly to S3 from the browser. Returns the public
 *   object URL (or null on failure / when running on the server).
 */
export async function saveReceiptImage(
  file: File,
  billId: string,
): Promise<string | null> {
  if (!blobEnabled) {
    return opfs.saveReceiptImage(file, billId);
  }

  // Server-side render path: never uploads (no File objects exist there).
  if (typeof window === "undefined") return null;

  // Client-side guard: reject oversized uploads before hitting the network.
  if (file.size > MAX_UPLOAD_BYTES) return null;

  try {
    // 1. Ask the server for a presigned PUT URL.
    const presignRes = await fetch("/api/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: file.name,
        type: file.type,
        size: file.size,
      }),
    });
    if (!presignRes.ok) return null;
    const { uploadUrl, publicUrl } = (await presignRes.json()) as {
      uploadUrl?: string;
      publicUrl?: string;
    };
    if (!uploadUrl || !publicUrl) return null;

    // 2. Upload directly to S3 from the browser.
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!putRes.ok) return null;

    return publicUrl;
  } catch {
    return null;
  }
}

/**
 * Return a displayable URL for a stored receipt.
 *
 * - Blob OFF: reads the OPFS file and creates an object URL (or null).
 * - Blob ON: the stored path is already a public S3 URL — return it as-is.
 */
export async function getReceiptURL(path: string): Promise<string | null> {
  if (!path) return null;
  if (blobEnabled) return path;
  return opfs.getReceiptURL(path);
}

/**
 * Delete a stored receipt.
 *
 * - Blob OFF: removes the OPFS file (no-op if missing).
 * - Blob ON (client): calls DELETE /api/uploads?url=... to purge the S3
 *   object server-side (the client holds no AWS credentials). Errors are
 *   swallowed so a failed cleanup never blocks the caller (e.g. bill delete).
 * - Blob ON (server): no-op (receipts are never saved server-side).
 */
export async function deleteReceiptImage(path: string): Promise<void> {
  if (!path) return;
  if (!blobEnabled) {
    await opfs.deleteReceiptImage(path);
    return;
  }
  if (typeof window === "undefined") return;
  try {
    await fetch(
      `/api/uploads?url=${encodeURIComponent(path)}`,
      { method: "DELETE" },
    );
  } catch {
    // Best-effort cleanup — don't surface failures to the user.
  }
}

/**
 * Whether any receipt storage backend is available in the current context.
 *
 * - Blob OFF: true only when OPFS is available in the browser.
 * - Blob ON: true on the client (uploads go to S3); false during SSR.
 */
export function isStorageAvailable(): boolean {
  if (blobEnabled) return typeof window !== "undefined";
  return opfs.isOPFSAvailable();
}
