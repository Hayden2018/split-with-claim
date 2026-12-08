/**
 * POST /api/uploads
 *
 * Returns a presigned S3 PUT URL plus the eventual public object URL.
 * The browser uploads the receipt image directly to S3 using the presigned
 * URL — the server never receives the file body. The client then stores the
 * returned `publicUrl` on the Bill.
 *
 * Request body: { name: string, type: string, size: number }
 * Response:    { uploadUrl: string, publicUrl: string, key: string }
 *
 * DELETE /api/uploads?url=<object-url>
 *
 * Deletes a previously uploaded receipt object from S3. The full public URL
 * is passed as a query param; the handler extracts the key and verifies it
 * belongs to this bucket's `receipts/` prefix before deleting.
 *
 * Both methods are disabled (404) when NEXT_PUBLIC_BLOB_ENABLED is not "true".
 * Requires all AWS S3 credentials to be configured (500 otherwise).
 */
import { NextRequest, NextResponse } from "next/server";
import {
  S3Client,
  DeleteObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { blobEnabled, aws, isS3Configured } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PRESIGN_TTL_SECONDS = 60;
const RECEIPTS_PREFIX = "receipts/";

/** Allowlist of safe raster image MIME types mapped to canonical extensions (excludes SVG). */
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/avif": "avif",
};

export async function POST(req: NextRequest) {
  if (!blobEnabled) {
    return NextResponse.json(
      { error: "Blob storage is not enabled" },
      { status: 404 },
    );
  }
  if (!isS3Configured()) {
    console.error(
      "[POST /api/uploads] S3 credentials missing (AWS_REGION, S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)",
    );
    return NextResponse.json(
      { error: "S3 not configured" },
      { status: 500 },
    );
  }

  let body: { name?: string; type?: string; size?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Expected JSON body" },
      { status: 400 },
    );
  }

  const name = body.name;
  const contentType = body.type?.toLowerCase();
  const size = body.size;

  if (!name || !contentType || typeof size !== "number") {
    return NextResponse.json(
      { error: "Missing 'name', 'type', or 'size'" },
      { status: 400 },
    );
  }
  const ext = ALLOWED_IMAGE_TYPES[contentType];
  if (!ext) {
    return NextResponse.json(
      { error: "Unsupported image format (use JPG, PNG, WebP, GIF, HEIC, or AVIF)" },
      { status: 415 },
    );
  }
  if (!Number.isInteger(size) || size <= 0) {
    return NextResponse.json(
      { error: "File size must be a positive integer" },
      { status: 400 },
    );
  }
  if (size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "File exceeds 10 MB limit" },
      { status: 413 },
    );
  }

  const key = `${RECEIPTS_PREFIX}${crypto.randomUUID()}.${ext}`;

  const client = new S3Client({
    region: aws.region,
    credentials: {
      accessKeyId: aws.accessKeyId!,
      secretAccessKey: aws.secretAccessKey!,
    },
  });

  let uploadUrl: string;
  try {
    uploadUrl = await getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: aws.bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
      }),
      { expiresIn: PRESIGN_TTL_SECONDS },
    );
  } catch (err) {
    console.error("[POST /api/uploads] Presign failed:", err);
    return NextResponse.json(
      { error: "Failed to generate upload URL" },
      { status: 500 },
    );
  }

  const publicUrl = `https://${aws.bucket}.s3.${aws.region}.amazonaws.com/${key}`;
  return NextResponse.json(
    { uploadUrl, publicUrl, key },
    { status: 201 },
  );
}

/**
 * Extract the S3 object key from a public URL belonging to this bucket's
 * receipts prefix. Returns null if the URL is malformed, targets another host,
 * or escapes `receipts/`.
 */
function extractKeyFromUrl(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const expectedHost = `${aws.bucket}.s3.${aws.region}.amazonaws.com`;
    if (parsed.hostname !== expectedHost) return null;
    const key = decodeURIComponent(parsed.pathname.slice(1));
    if (!key.startsWith(RECEIPTS_PREFIX) || key.includes("..")) return null;
    return key;
  } catch {
    return null;
  }
}

export async function DELETE(req: NextRequest) {
  if (!blobEnabled) {
    return NextResponse.json(
      { error: "Blob storage is not enabled" },
      { status: 404 },
    );
  }
  if (!isS3Configured()) {
    return NextResponse.json(
      { error: "S3 not configured" },
      { status: 500 },
    );
  }

  const urlParam = req.nextUrl.searchParams.get("url");
  if (!urlParam) {
    return NextResponse.json(
      { error: "Missing 'url' query parameter" },
      { status: 400 },
    );
  }

  const key = extractKeyFromUrl(urlParam);
  if (!key) {
    return NextResponse.json(
      { error: "URL does not belong to the configured S3 receipts prefix" },
      { status: 400 },
    );
  }

  const client = new S3Client({
    region: aws.region,
    credentials: {
      accessKeyId: aws.accessKeyId!,
      secretAccessKey: aws.secretAccessKey!,
    },
  });

  try {
    await client.send(
      new DeleteObjectCommand({ Bucket: aws.bucket, Key: key }),
    );
  } catch (err) {
    console.error("[DELETE /api/uploads] S3 DeleteObject failed:", err);
    return NextResponse.json(
      { error: "Failed to delete image" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
