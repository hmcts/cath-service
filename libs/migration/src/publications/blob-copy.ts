import { CONTAINER, type ContainerName, deleteBlob, downloadBlob, getBlobChecksum, uploadBlobWithMd5 } from "@hmcts/azure-blob";
import { errorName } from "./error-name.js";
import { isReadBackMatch, md5 } from "./file-verification.js";
import { FILE_TYPE } from "./source.js";

const MAX_ATTEMPTS = 2;
// AI CaTH reads blobs by exact name, so nothing serves a file under this prefix
const STAGING_PREFIX = "migration-staging";
const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Where AI CaTH keeps each kind of file: the payload (JSON or flat file) under the bare artefact ID, as ingestion
// stores it, and the generated files under the names the PDF and Excel generators use
export function targetBlobFor(artefactId: string, fileType: string): TargetBlob | undefined {
  switch (fileType) {
    case FILE_TYPE.JSON:
    case FILE_TYPE.FLAT_FILE:
      return { container: CONTAINER.ARTEFACT, name: artefactId };
    case FILE_TYPE.PDF:
      return { container: CONTAINER.PUBLICATIONS, name: `${artefactId}.pdf`, contentType: "application/pdf" };
    case FILE_TYPE.EXCEL:
      return { container: CONTAINER.PUBLICATIONS, name: `${artefactId}.xlsx`, contentType: XLSX_CONTENT_TYPE };
    default:
      return undefined;
  }
}

// Where an update's file is uploaded and checked before AI CaTH's copy is replaced
export function stagingBlobFor(target: TargetBlob, runId: string): TargetBlob {
  return { ...target, name: `${STAGING_PREFIX}/${runId}/${target.name}` };
}

// Uploads, reads the blob's size and MD5 back and compares them with the source bytes, trying once more on a mismatch
export async function uploadVerified(target: TargetBlob, file: { buffer: Buffer; md5: Buffer }): Promise<boolean> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await uploadBlobWithMd5(target.name, file.buffer, { contentMd5: file.md5, contentType: target.contentType }, target.container);
      if (isReadBackMatch(await getBlobChecksum(target.name, target.container), file)) return true;
      console.error(`Migrate publications read-back mismatch: container=${target.container} attempt=${attempt}`);
    } catch (error) {
      console.error(`Migrate publications upload failed: container=${target.container} attempt=${attempt} error=${errorName(error)}`);
    }
  }
  return false;
}

// Best effort: a blob left behind is overwritten by the next run, and has no database row pointing at it
export async function deleteBlobs(targets: TargetBlob[]): Promise<void> {
  for (const target of targets) {
    await deleteBlob(target.name, target.container).catch((error: unknown) =>
      console.error(`Migrate publications could not delete a blob: container=${target.container} error=${errorName(error)}`)
    );
  }
}

// AI CaTH's current copy, kept in memory while an update replaces it; null when there is none
export async function readBackup(target: TargetBlob): Promise<Buffer | null> {
  return downloadBlob(target.name, target.container);
}

// Puts AI CaTH's earlier copy back, or removes the new one when there was none before
export async function restoreBlob(target: TargetBlob, backup: Buffer | null): Promise<boolean> {
  if (backup === null) {
    await deleteBlobs([target]);
    return true;
  }
  return uploadVerified(target, { buffer: backup, md5: md5(backup) });
}

export interface TargetBlob {
  container: ContainerName;
  name: string;
  contentType?: string;
}
