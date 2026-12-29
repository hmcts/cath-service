import type { MigrationPublication, MigrationPublicationSearch } from "@hmcts/pip-api-client";
import { PUBLICATION_FAILURE_REASON } from "./mapping.js";

export const FILE_TYPE = {
  JSON: "JSON",
  FLAT_FILE: "FLAT_FILE",
  PDF: "PDF",
  ADDITIONAL_PDF: "ADDITIONAL_PDF",
  EXCEL: "EXCEL"
} as const;

export const FILE_STATUS = {
  FOUND: "FOUND",
  NOT_FOUND: "NOT_FOUND",
  ERROR: "ERROR"
} as const;

// The contract of /migration-support/publication and /publication/files on pip-data-management. The metadata is
// fetched unfiltered (content and display dates cannot be filtered in OG CaTH); files are fetched by last-received
// day (from = to = day, or a wider range when an artefact is not in its day's manifest), as a zip whose manifest
// lists every file of every artefact received in the range.
export interface PublicationSource {
  // interactive: called inside a web request, so it must fail fast rather than retry. The signal stops a background
  // fetch when the pod is stopping; the promise then rejects with RunStoppedError.
  fetchPublications(mode?: FetchMode, signal?: AbortSignal): Promise<SourcePublication[]>;
  // runTag names the temporary file, so concurrent downloads of different runs never share one
  fetchPublicationFiles(range: DayRange, runTag: string, signal?: AbortSignal): Promise<FileBundle>;
}

export interface FileBundle {
  manifest: ManifestEntry[];
  // Resolves the entry's bytes once its CRC-32 has been checked; rejects with EntryChecksumError otherwise
  readEntry(path: string): Promise<Buffer>;
  dispose(): Promise<void>;
}

export class PublicationSourceUnavailableError extends Error {
  constructor(readonly reason: SourceUnavailableReason) {
    super(`OG CaTH publication source unavailable: ${reason}`);
    this.name = "PublicationSourceUnavailableError";
  }
}

// The day's files could not be used (a 400, a corrupt zip, no manifest, or over a size limit). The day's artefacts
// fail with the reason and the run carries on, unless the error is fatal (temporary storage is short), when it stops.
export class FileBundleError extends Error {
  constructor(
    readonly detail: string,
    readonly isFatal = false,
    readonly reason: string = PUBLICATION_FAILURE_REASON.FILE_ERROR
  ) {
    super(`OG CaTH publication files could not be read: ${detail}`);
    this.name = "FileBundleError";
  }
}

// The run was asked to stop (SIGTERM, or it lost its lock) while a download was in progress
export class RunStoppedError extends Error {
  constructor() {
    super("The migration run was stopped during a download");
    this.name = "RunStoppedError";
  }
}

export class EntryChecksumError extends Error {
  constructor(readonly path: string) {
    super("Zip entry failed its CRC-32 check");
    this.name = "EntryChecksumError";
  }
}

export interface ManifestFile {
  fileName: string;
  fileType: string;
  status: string;
  size?: number | null;
  path?: string | null;
}

export interface ManifestEntry {
  artefactId: string;
  files: ManifestFile[];
}

export type SourcePublication = MigrationPublication;
export type SourcePublicationSearch = MigrationPublicationSearch;

export type SourceUnavailableReason = "unreachable" | "timeout" | "not-authorised" | "unexpected-response" | "not-configured";

// Inclusive ISO dates (yyyy-MM-dd) on the last received date
export interface DayRange {
  from: string;
  to: string;
}

export type FetchMode = "background" | "interactive";
