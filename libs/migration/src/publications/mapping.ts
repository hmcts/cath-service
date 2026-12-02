import path from "node:path";
import { UUID_PATTERN } from "./options-validation.js";
import type { PublicationReferenceData } from "./reference-data.js";
import { toLondonDay } from "./selection.js";
import type { SourcePublication } from "./source.js";

export const PUBLICATION_RECORD_TYPE = {
  ARTEFACT: "ARTEFACT",
  FILE: "FILE"
} as const;

export const PUBLICATION_RECORD_TYPES: string[] = Object.values(PUBLICATION_RECORD_TYPE);

// In the order the run page lists them
export const PUBLICATION_FAILURE_REASON = {
  INVALID_ARTEFACT_ID: "INVALID_ARTEFACT_ID",
  LIST_TYPE_NOT_FOUND: "LIST_TYPE_NOT_FOUND",
  LOCATION_NOT_FOUND: "LOCATION_NOT_FOUND",
  UNMAPPED_TYPE: "UNMAPPED_TYPE",
  UNMAPPED_SENSITIVITY: "UNMAPPED_SENSITIVITY",
  UNMAPPED_LANGUAGE: "UNMAPPED_LANGUAGE",
  INVALID_DATES: "INVALID_DATES",
  INVALID_PAYLOAD: "INVALID_PAYLOAD",
  FILE_MISSING: "FILE_MISSING",
  FILE_ERROR: "FILE_ERROR",
  FILE_SIZE_MISMATCH: "FILE_SIZE_MISMATCH",
  FILE_CHECKSUM_MISMATCH: "FILE_CHECKSUM_MISMATCH",
  FILE_LIMIT_EXCEEDED: "FILE_LIMIT_EXCEEDED",
  TEMP_STORAGE_LOW: "TEMP_STORAGE_LOW",
  FILE_VERIFY_FAILED: "FILE_VERIFY_FAILED",
  WRITE_FAILED: "WRITE_FAILED"
} as const;

// OG CaTH data AI CaTH cannot take as it is. Real data is expected to have some, so they are reported but do not count
// towards the failure threshold, which is there to stop a run that is failing for a systemic reason (files, storage)
export const DATA_FAILURE_REASONS: string[] = [
  PUBLICATION_FAILURE_REASON.INVALID_ARTEFACT_ID,
  PUBLICATION_FAILURE_REASON.LIST_TYPE_NOT_FOUND,
  PUBLICATION_FAILURE_REASON.LOCATION_NOT_FOUND,
  PUBLICATION_FAILURE_REASON.UNMAPPED_TYPE,
  PUBLICATION_FAILURE_REASON.UNMAPPED_SENSITIVITY,
  PUBLICATION_FAILURE_REASON.UNMAPPED_LANGUAGE,
  PUBLICATION_FAILURE_REASON.INVALID_DATES
];

// OG CaTH data left out on purpose. These are skips, not failures: they never count towards the failure threshold,
// and each one is noted against the artefact so the run page can list them by reason.
export const PUBLICATION_EXCLUSION_REASON = {
  TEST_LOCATION: "TEST_LOCATION",
  NO_MATCH_LOCATION: "NO_MATCH_LOCATION",
  OG_LOCATION_NOT_IN_REFERENCE_DATA: "OG_LOCATION_NOT_IN_REFERENCE_DATA",
  TEST_PROVENANCE: "TEST_PROVENANCE",
  DEPRECATED_LIST_TYPE: "DEPRECATED_LIST_TYPE",
  LIST_TYPE_NOT_VIEWABLE: "LIST_TYPE_NOT_VIEWABLE"
} as const;

export const PUBLICATION_SKIP_REASON = {
  ALREADY_IN_AI_CATH: "ALREADY_IN_AI_CATH",
  SAME_PUBLICATION_IN_AI_CATH: "SAME_PUBLICATION_IN_AI_CATH",
  ...PUBLICATION_EXCLUSION_REASON,
  ADDITIONAL_PDF_NOT_SUPPORTED: "ADDITIONAL_PDF_NOT_SUPPORTED",
  NOT_IN_OG_CATH: "NOT_IN_OG_CATH",
  ARTEFACT_NOT_MIGRATED: "ARTEFACT_NOT_MIGRATED"
} as const;

export const PUBLICATION_NOTE_KIND = {
  NOT_MIGRATED: "NOT_MIGRATED",
  TRANSFORMED: "TRANSFORMED"
} as const;

// OG CaTH values with an AI CaTH equivalent. INTERNAL sensitivity and the JUDGEMENTS_AND_OUTCOMES type have none, so
// they fail rather than being guessed at. OG CaTH's GENERAL_PUBLICATION payloads are lists AI CaTH renders as such.
const TYPE_MAP: Record<string, string> = { LIST: "LIST", LCSU: "LCSU", GENERAL_PUBLICATION: "LIST" };
const SENSITIVITY_MAP: Record<string, string> = { PUBLIC: "PUBLIC", PRIVATE: "PRIVATE", CLASSIFIED: "CLASSIFIED" };
const LANGUAGE_MAP: Record<string, string> = { ENGLISH: "ENGLISH", WELSH: "WELSH", BI_LINGUAL: "BILINGUAL", BILINGUAL: "BILINGUAL" };
const LOCATION_ID = /^\d+$/;
// OG CaTH's E2E, performance and automated test courts
const TEST_LOCATION_IDS = ["996", "999", "5555"];
// OG CaTH SSCS courts with no provenance reference, so AI CaTH's reference data cannot hold them
const LOCATION_IDS_NOT_IN_REFERENCE_DATA = ["4", "5", "6", "7", "8", "10", "12"];
// OG CaTH gives a publication this location when its provenance location ID matched no court
const NO_MATCH_PREFIX = "NoMatch";
const TEST_PROVENANCES = ["RandomProvenance", "EMULATOR"];
// Deprecated in OG CaTH, with no AI CaTH list type or schema
const DEPRECATED_LIST_TYPES = ["CROWN_DAILY_LIST", "CROWN_FIRM_LIST", "SSCS_DAILY_LIST"];
// AI CaTH has no schema or page for these, so a JSON payload could not be viewed; flat files still migrate
const NO_PAGE_LIST_TYPES = [
  "BUSINESS_AND_PROPERTY_DAILY_CAUSE_LIST",
  "PCOL_DAILY_CAUSE_LIST",
  "MENTAL_HEALTH_TRIBUNAL_HEARING_LIST",
  "TRAFFIC_VIRTUAL_COURTS_LIST",
  "CIRCUIT_COMMERCIAL_COURT_DAILY_CAUSE_LIST",
  "HIGH_COURT_CIVIL_DAILY_CAUSE_LIST",
  "HIGH_COURT_FAMILY_DAILY_CAUSE_LIST"
];
// OG CaTH name to AI CaTH name, for list types AI CaTH renamed
const LIST_TYPE_RENAMES: Record<string, string> = {
  CROWN_ADVANCE_PDDA_LIST: "CROWN_ADVANCED_PDDA_LIST",
  INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST: "INTERIM_APPLICATIONS_DAILY_CAUSE_LIST"
};

// Pure: the artefact as AI CaTH stores it, keeping the OG CaTH artefact ID so links, re-runs and #1485 all match
export function mapPublication(publication: SourcePublication, reference: PublicationReferenceData): MappingResult {
  const fail = (reason: PublicationFailureReason, detail?: string): MappingResult => ({ kind: "failed", reason, detail });

  // Before any failure check, so OG CaTH test data is reported as left out, whatever else is wrong with it
  const exclusion = findExclusion(publication);
  if (exclusion) return { kind: "excluded", ...exclusion };

  // AI CaTH's artefact_id is a UUID column; anything else would fail the whole batch's lookup, not just this record
  if (!UUID_PATTERN.test(publication.artefactId)) return fail(PUBLICATION_FAILURE_REASON.INVALID_ARTEFACT_ID);

  const ogListTypeName = publication.listType ?? "";
  const listTypeName = LIST_TYPE_RENAMES[ogListTypeName] ?? ogListTypeName;
  const listTypeId = reference.listTypeIdByName.get(listTypeName);
  if (listTypeId === undefined) return fail(PUBLICATION_FAILURE_REASON.LIST_TYPE_NOT_FOUND, `list type ${listTypeName || "(none)"}`);

  const locationId = publication.locationId ?? "";
  if (!LOCATION_ID.test(locationId) || !reference.locationIds.has(Number(locationId))) {
    return fail(PUBLICATION_FAILURE_REASON.LOCATION_NOT_FOUND, `location ${locationId || "(none)"}`);
  }

  const type = TYPE_MAP[publication.type ?? ""];
  if (!type) return fail(PUBLICATION_FAILURE_REASON.UNMAPPED_TYPE, `type ${publication.type ?? "(none)"}`);

  const sensitivity = SENSITIVITY_MAP[publication.sensitivity ?? ""];
  if (!sensitivity) return fail(PUBLICATION_FAILURE_REASON.UNMAPPED_SENSITIVITY, `sensitivity ${publication.sensitivity ?? "(none)"}`);

  const language = LANGUAGE_MAP[publication.language ?? ""];
  if (!language) return fail(PUBLICATION_FAILURE_REASON.UNMAPPED_LANGUAGE, `language ${publication.language ?? "(none)"}`);

  const dates = mapDates(publication);
  if (!dates) return fail(PUBLICATION_FAILURE_REASON.INVALID_DATES);

  const isFlatFile = publication.isFlatFile === true;
  return {
    kind: "mapped",
    artefact: {
      artefactId: publication.artefactId.toLowerCase(),
      type,
      locationId,
      listTypeId,
      listTypeName,
      sensitivity,
      language,
      provenance: publication.provenance ?? "",
      isFlatFile,
      sourceArtefactId: mapSourceArtefactId(publication, isFlatFile),
      supersededCount: publication.supersededCount ?? 0,
      ...dates
    },
    search: (publication.searchData ?? [])
      .map((search) => ({ caseNumber: search.caseNumber ?? null, caseName: search.caseName ?? null }))
      .filter((search) => search.caseNumber !== null || search.caseName !== null)
  };
}

// The key AI CaTH supersedes a publication on when it is uploaded again (createArtefact)
export function supersedeKey(key: SupersedeKeyFields): string {
  return [key.locationId, key.listTypeId, key.contentDate.toISOString().slice(0, 10), key.language, key.provenance].join("|");
}

function findExclusion(publication: SourcePublication): { reason: PublicationExclusionReason; detail: string } | undefined {
  const locationId = publication.locationId ?? "";
  const provenance = publication.provenance ?? "";
  const listType = publication.listType ?? "";
  if (TEST_LOCATION_IDS.includes(locationId)) return { reason: PUBLICATION_EXCLUSION_REASON.TEST_LOCATION, detail: `location ${locationId}` };
  if (locationId.startsWith(NO_MATCH_PREFIX)) return { reason: PUBLICATION_EXCLUSION_REASON.NO_MATCH_LOCATION, detail: `location ${locationId}` };
  if (LOCATION_IDS_NOT_IN_REFERENCE_DATA.includes(locationId)) {
    return { reason: PUBLICATION_EXCLUSION_REASON.OG_LOCATION_NOT_IN_REFERENCE_DATA, detail: `location ${locationId}` };
  }
  if (TEST_PROVENANCES.includes(provenance)) return { reason: PUBLICATION_EXCLUSION_REASON.TEST_PROVENANCE, detail: `provenance ${provenance}` };
  if (DEPRECATED_LIST_TYPES.includes(listType)) return { reason: PUBLICATION_EXCLUSION_REASON.DEPRECATED_LIST_TYPE, detail: `list type ${listType}` };
  if (NO_PAGE_LIST_TYPES.includes(listType) && publication.isFlatFile !== true) {
    return { reason: PUBLICATION_EXCLUSION_REASON.LIST_TYPE_NOT_VIEWABLE, detail: `list type ${listType}` };
  }
  return undefined;
}

// OG CaTH writes dates as yyyy-MM-dd'T'HH:mm:ss'Z', so they are read as UTC; the content date is the London calendar date
function mapDates(publication: SourcePublication): Pick<TargetArtefact, "contentDate" | "displayFrom" | "displayTo" | "lastReceivedDate"> | undefined {
  const contentDay = toLondonDay(publication.contentDate);
  const displayFrom = parseOptionalDate(publication.displayFrom);
  const displayTo = parseOptionalDate(publication.displayTo);
  const lastReceivedDate = parseOptionalDate(publication.lastReceivedDate);
  if (!contentDay || displayFrom === undefined || displayTo === undefined || !lastReceivedDate) return undefined;
  if (displayFrom && displayTo && displayFrom > displayTo) return undefined;
  return { contentDate: new Date(`${contentDay}T00:00:00Z`), displayFrom, displayTo, lastReceivedDate };
}

// undefined: present but unreadable; null: absent
function parseOptionalDate(value: string | null | undefined): Date | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : new Date(time);
}

// AI CaTH takes a flat file's content type from the extension of its source artefact ID (file-retrieval.ts), so a
// name without one borrows the extension of the OG CaTH blob
function mapSourceArtefactId(publication: SourcePublication, isFlatFile: boolean): string | null {
  const sourceArtefactId = publication.sourceArtefactId ?? null;
  if (!isFlatFile || !sourceArtefactId || path.extname(sourceArtefactId)) return sourceArtefactId;
  const extension = path.extname(blobName(publication.payload));
  return extension ? `${sourceArtefactId}${extension}` : sourceArtefactId;
}

function blobName(payload: string | null | undefined): string {
  if (!payload) return "";
  try {
    return decodeURIComponent(new URL(payload).pathname.split("/").pop() ?? "");
  } catch {
    return payload.split("/").pop() ?? "";
  }
}

export type PublicationFailureReason = (typeof PUBLICATION_FAILURE_REASON)[keyof typeof PUBLICATION_FAILURE_REASON];
export type PublicationExclusionReason = (typeof PUBLICATION_EXCLUSION_REASON)[keyof typeof PUBLICATION_EXCLUSION_REASON];
export type PublicationSkipReason = (typeof PUBLICATION_SKIP_REASON)[keyof typeof PUBLICATION_SKIP_REASON];

export interface TargetArtefact {
  artefactId: string;
  type: string;
  locationId: string;
  listTypeId: number;
  listTypeName: string;
  contentDate: Date;
  sensitivity: string;
  language: string;
  displayFrom: Date | null;
  displayTo: Date | null;
  lastReceivedDate: Date;
  isFlatFile: boolean;
  provenance: string;
  supersededCount: number;
  sourceArtefactId: string | null;
}

export interface TargetSearch {
  caseNumber: string | null;
  caseName: string | null;
}

type SupersedeKeyFields = Pick<TargetArtefact, "locationId" | "listTypeId" | "contentDate" | "language" | "provenance">;

export type MappingResult =
  | { kind: "mapped"; artefact: TargetArtefact; search: TargetSearch[] }
  | { kind: "excluded"; reason: PublicationExclusionReason; detail: string }
  | { kind: "failed"; reason: PublicationFailureReason; detail?: string };
