import { rm } from "node:fs/promises";
import { crc32 } from "node:zlib";
import yauzl, { type Entry, type ZipFile } from "yauzl";
import type { DownloadLimits } from "./download-limits.js";
import { PUBLICATION_FAILURE_REASON } from "./mapping.js";
import { EntryChecksumError, type FileBundle, FileBundleError, type ManifestEntry } from "./source.js";

const MANIFEST_NAME = "manifest.json";

// Reads the central directory, so manifest.json (written last) is read before any file. yauzl checks entry sizes
// but not CRC-32, so each entry's CRC is computed here. Each entry is read into memory, so the central directory
// is checked against the limits before any entry is read: yauzl's validateEntrySizes then stops an entry whose
// data is longer than its header says. dispose() closes the zip and deletes it.
export async function openZipFileBundle(zipPath: string, limits: ZipLimits): Promise<FileBundle> {
  let zip: ZipFile | undefined;
  try {
    zip = await openZip(zipPath);
    if (zip.entryCount > limits.maxEntries) throw limitError(`more than ${limits.maxEntries} entries in the zip`);
    const entries = await readEntries(zip);
    checkSizes(entries, limits);
    const manifestEntry = entries.get(MANIFEST_NAME);
    if (!manifestEntry) throw new FileBundleError("no manifest.json in the zip");

    const manifest = parseManifest(await readVerified(zip, manifestEntry));
    const openZipFile = zip;

    return {
      manifest,
      readEntry: async (path) => {
        const entry = entries.get(path);
        if (!entry) throw new FileBundleError("entry not in the zip");
        return readVerified(openZipFile, entry);
      },
      dispose: async () => {
        openZipFile.close();
        await rm(zipPath, { force: true });
      }
    };
  } catch (error) {
    zip?.close();
    await rm(zipPath, { force: true });
    if (error instanceof FileBundleError || error instanceof EntryChecksumError) throw error;
    throw new FileBundleError("corrupt zip");
  }
}

function openZip(zipPath: string): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, autoClose: false, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) reject(error ?? new Error("zip not opened"));
      else resolve(zip);
    });
  });
}

function readEntries(zip: ZipFile): Promise<Map<string, Entry>> {
  return new Promise((resolve, reject) => {
    const entries = new Map<string, Entry>();
    zip.on("entry", (entry: Entry) => {
      if (!entry.fileName.endsWith("/")) entries.set(entry.fileName, entry);
      zip.readEntry();
    });
    zip.once("end", () => resolve(entries));
    zip.once("error", reject);
    zip.readEntry();
  });
}

function checkSizes(entries: Map<string, Entry>, limits: ZipLimits): void {
  let total = 0;
  for (const entry of entries.values()) {
    if (entry.uncompressedSize > limits.maxEntryBytes) throw limitError(`an entry is larger than ${limits.maxEntryBytes} bytes`);
    total += entry.uncompressedSize;
  }
  if (total > limits.maxTotalUncompressedBytes) throw limitError(`the entries come to more than ${limits.maxTotalUncompressedBytes} bytes`);
}

function limitError(detail: string): FileBundleError {
  return new FileBundleError(detail, false, PUBLICATION_FAILURE_REASON.FILE_LIMIT_EXCEEDED);
}

function readVerified(zip: ZipFile, entry: Entry): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (error, stream) => {
      if (error || !stream) return reject(error ?? new Error("entry not opened"));
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.once("error", reject);
      stream.once("end", () => {
        const buffer = Buffer.concat(chunks);
        if (crc32(buffer) >>> 0 !== entry.crc32 >>> 0) reject(new EntryChecksumError(entry.fileName));
        else resolve(buffer);
      });
    });
  });
}

function parseManifest(buffer: Buffer): ManifestEntry[] {
  let value: unknown;
  try {
    value = JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new FileBundleError("manifest.json is not JSON");
  }
  if (!Array.isArray(value) || !value.every(isManifestEntry)) throw new FileBundleError("manifest.json is not a list of artefacts");
  return value;
}

function isManifestEntry(value: unknown): value is ManifestEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.artefactId === "string" &&
    Array.isArray(entry.files) &&
    entry.files.every(
      (file) =>
        typeof file === "object" && file !== null && typeof file.fileName === "string" && typeof file.fileType === "string" && typeof file.status === "string"
    )
  );
}

export type ZipLimits = Pick<DownloadLimits, "maxEntries" | "maxEntryBytes" | "maxTotalUncompressedBytes">;
