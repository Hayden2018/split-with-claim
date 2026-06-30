/**
 * POST /api/uploads
 *
 * Receives a receipt image as multipart/form-data (field `file`) and uploads
 * it to AWS S3 with public-read ACL. Returns `{ url }` — the public object
 * URL to store on the Bill.
 *
 * DELETE /api/uploads?url=<object-url>
 *
 * Deletes a previously uploaded receipt object from S3. The full public URL
 * is passed as a query param; the handler extracts the key and verifies it
 * belongs to this bucket before deleting, so arbitrary keys cannot be purged.
 *
 * Both methods are disabled (404) when NEXT_PUBLIC_BLOB_ENABLED is not "true".
 * Requires all AWS S3 credentials to be configured (500 otherwise).
 */
import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { blobEnabled, aws, isS3Configured } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Extract a lowercase extension from a filename, defaulting to "jpg". */
function getExtension(name: string): string {
  const parts = name.split(".");
  if (parts.length > 1 && parts[parts.length - 1]) {
    return parts[parts.length - 1].toLowerCase();
  }
  return "jpg";
}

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

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data" },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Missing 'file' field" },
      { status: 400 },
    );
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json(
      { error: "File must be an image" },
      { status: 415 },
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "File exceeds 10 MB limit" },
      { status: 413 },
    );
  }

  const ext = getExtension(file.name);
  const key = `receipts/${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const client = new S3Client({
    region: aws.region,
    credentials: {
      accessKeyId: aws.accessKeyId!,
      secretAccessKey: aws.secretAccessKey!,
    },
  });

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: aws.bucket,
        Key: key,
        Body: buffer,
        ContentType: file.type,
        ACL: "public-read",
      }),
    );
  } catch (err) {
    console.error("[POST /api/uploads] S3 PutObject failed:", err);
    return NextResponse.json(
      { error: "Failed to upload image" },
      { status: 500 },
    );
  }

  const url = `https://${aws.bucket}.s3.${aws.region}.amazonaws.com/${key}`;
  return NextResponse.json({ url }, { status: 201 });
}

/**
 * Extract the S3 object key from a public URL belonging to this bucket.
 * Returns null if the URL is malformed or does not target the configured
 * bucket, so callers cannot delete arbitrary objects.
 */
function extractKeyFromUrl(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const expectedHost = `${aws.bucket}.s3.${aws.region}.amazonaws.com`;
    if (parsed.hostname !== expectedHost) return null;
    // pathname starts with "/", e.g. "/receipts/abc.jpg"
    const key = decodeURIComponent(parsed.pathname.slice(1));
    return key || null;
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
      { error: "URL does not belong to the configured S3 bucket" },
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
