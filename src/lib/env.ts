/**
 * Centralized environment configuration.
 *
 * Two NEXT_PUBLIC_ feature flags (readable by both client and server) control
 * optional backing services. Both default to `false` when unset, so the app
 * runs as a pure local SPA out of the box.
 *
 *   NEXT_PUBLIC_DB_ENABLED   — enables Postgres-backed shared trips + sync.
 *   NEXT_PUBLIC_BLOB_ENABLED — enables AWS S3 receipt image storage.
 *
 * Non-public AWS credentials are read server-side only and never inlined into
 * the client bundle (they are accessed exclusively from Route Handlers /
 * Server Components running on the nodejs runtime).
 */

const isServer = typeof window === "undefined";

/** Parse a boolean-ish env value: only the literal string "true" is truthy. */
function flag(value: string | undefined): boolean {
  return value === "true";
}

/** Public flags — safe to read on both client and server. */
export const dbEnabled = flag(process.env.NEXT_PUBLIC_DB_ENABLED);
export const blobEnabled = flag(process.env.NEXT_PUBLIC_BLOB_ENABLED);

/**
 * Server-only AWS S3 configuration.
 *
 * On the client these resolve to `undefined` (the env vars are not prefixed
 * with NEXT_PUBLIC_), so they are tree-shaken out of the client bundle. The
 * `isServer` guard makes the intent explicit and avoids accidental use.
 */
export const aws = {
  region: isServer ? process.env.AWS_REGION : undefined,
  bucket: isServer ? process.env.S3_BUCKET : undefined,
  accessKeyId: isServer ? process.env.AWS_ACCESS_KEY_ID : undefined,
  secretAccessKey: isServer ? process.env.AWS_SECRET_ACCESS_KEY : undefined,
};

/** True when all required AWS S3 credentials are present (server-side only). */
export function isS3Configured(): boolean {
  return (
    isServer &&
    !!aws.region &&
    !!aws.bucket &&
    !!aws.accessKeyId &&
    !!aws.secretAccessKey
  );
}
