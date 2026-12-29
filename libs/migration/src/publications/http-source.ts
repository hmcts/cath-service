import { statfs } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { downloadMigrationPublicationFiles, getMigrationPublications, type MigrationPublicationFilesResult } from "@hmcts/pip-api-client";
import { type DownloadLimits, readDownloadLimits } from "./download-limits.js";
import { PUBLICATION_FAILURE_REASON } from "./mapping.js";
import { FileBundleError, type PublicationSource, PublicationSourceUnavailableError, RunStoppedError } from "./source.js";
import { openZipFileBundle } from "./zip-file-bundle.js";

export function createHttpPublicationSource(tempDir = os.tmpdir(), limits: DownloadLimits = readDownloadLimits()): PublicationSource {
  return {
    fetchPublications: async (mode = "background", signal) => {
      const result = await getMigrationPublications({}, mode, signal);
      switch (result.kind) {
        case "publications":
          return result.publications;
        case "aborted":
          throw new RunStoppedError();
        case "not-configured":
          throw new PublicationSourceUnavailableError("not-configured");
        case "unauthorised":
          throw new PublicationSourceUnavailableError("not-authorised");
        case "unexpected-response":
          throw new PublicationSourceUnavailableError("unexpected-response");
        case "unavailable":
          throw new PublicationSourceUnavailableError(result.reason === "timeout" ? "timeout" : "unreachable");
      }
    },
    fetchPublicationFiles: async ({ from, to }, runTag, signal) => {
      const days = from === to ? from : `${from}-${to}`;
      const zipPath = path.join(tempDir, `migration-${runTag.replace(/[^a-zA-Z0-9-]/g, "")}-${days}.zip`);
      const maxBytes = await downloadCap(tempDir, limits);
      const result = await downloadMigrationPublicationFiles({ lastReceivedDateFrom: from, lastReceivedDateTo: to }, zipPath, { maxBytes, signal });
      throwUnlessDownloaded(result, limits);
      return openZipFileBundle(zipPath, limits);
    }
  };
}

// The zip may use what is free on the temporary disk, less the reserve, up to the zip limit. statfs reports the
// node's disk, not the pod's ephemeral-storage limit, so the zip limit is what keeps a pod under its limit.
async function downloadCap(tempDir: string, limits: DownloadLimits): Promise<number> {
  const free = await freeBytes(tempDir);
  if (free === undefined) return limits.maxZipBytes;
  const room = free - limits.minFreeTempBytes;
  if (room <= 0) throw tempStorageError(`less than ${limits.minFreeTempBytes} bytes free in temporary storage`);
  return Math.min(limits.maxZipBytes, room);
}

async function freeBytes(directory: string): Promise<number | undefined> {
  try {
    const stats = await statfs(directory);
    return stats.bavail * stats.bsize;
  } catch {
    return undefined;
  }
}

function throwUnlessDownloaded(result: MigrationPublicationFilesResult, limits: DownloadLimits): void {
  switch (result.kind) {
    case "downloaded":
      return;
    case "too-large":
      // Stopped by the room left on the disk rather than the zip limit: later days would not fit either
      if (result.limitBytes < limits.maxZipBytes) throw tempStorageError("temporary storage filled before the download finished");
      throw new FileBundleError(`zip larger than ${limits.maxZipBytes} bytes`, false, PUBLICATION_FAILURE_REASON.FILE_LIMIT_EXCEEDED);
    case "no-space":
      throw tempStorageError("temp storage");
    case "aborted":
      throw new RunStoppedError();
    case "unexpected-response":
      throw new FileBundleError(`OG CaTH returned HTTP ${result.status}`);
    case "not-configured":
      throw new PublicationSourceUnavailableError("not-configured");
    case "unauthorised":
      throw new PublicationSourceUnavailableError("not-authorised");
    case "unavailable":
      throw new PublicationSourceUnavailableError(result.reason === "timeout" ? "timeout" : "unreachable");
  }
}

function tempStorageError(detail: string): FileBundleError {
  return new FileBundleError(detail, true, PUBLICATION_FAILURE_REASON.TEMP_STORAGE_LOW);
}
