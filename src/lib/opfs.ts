/**
 * Origin Private File System (OPFS) helpers for storing receipt images.
 * All functions are guarded for browser availability (safe during SSR).
 */

const RECEIPTS_DIR = "receipts";

function getRoot(): Promise<FileSystemDirectoryHandle> | null {
  if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) {
    return null;
  }
  return navigator.storage.getDirectory();
}

async function getReceiptsDir(): Promise<FileSystemDirectoryHandle | null> {
  const root = await getRoot();
  if (!root) return null;
  return root.getDirectoryHandle(RECEIPTS_DIR, { create: true });
}

/** Extract file extension from a File's name, defaulting to "jpg". */
function getExtension(file: File): string {
  const parts = file.name.split(".");
  if (parts.length > 1 && parts[parts.length - 1]) {
    return parts[parts.length - 1].toLowerCase();
  }
  return "jpg";
}

/**
 * Save a receipt image to OPFS at `/receipts/{billId}.{ext}`.
 * Returns the OPFS path string to store on the Bill, or null if OPFS unavailable.
 */
export async function saveReceiptImage(
  file: File,
  billId: string,
): Promise<string | null> {
  const dir = await getReceiptsDir();
  if (!dir) return null;
  const ext = getExtension(file);
  const fileName = `${billId}.${ext}`;
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await file.stream().pipeTo(writable);
  return `/${RECEIPTS_DIR}/${fileName}`;
}

/**
 * Read a receipt image from OPFS and return an object URL for rendering.
 * Returns null if OPFS unavailable or file not found.
 */
export async function getReceiptURL(path: string): Promise<string | null> {
  if (!path) return null;
  const dir = await getReceiptsDir();
  if (!dir) return null;
  const fileName = path.split("/").pop();
  if (!fileName) return null;
  try {
    const fileHandle = await dir.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

/** Delete a receipt image from OPFS by path. No-op if unavailable or missing. */
export async function deleteReceiptImage(path: string): Promise<void> {
  if (!path) return;
  const dir = await getReceiptsDir();
  if (!dir) return;
  const fileName = path.split("/").pop();
  if (!fileName) return;
  try {
    await dir.removeEntry(fileName);
  } catch {
    // File may not exist; ignore.
  }
}

/** Check if OPFS is available in the current environment. */
export function isOPFSAvailable(): boolean {
  return typeof navigator !== "undefined" && !!navigator.storage?.getDirectory;
}
