import { formatSize } from "../../publications/size-formatting.js";
import { en as migrationEn } from "../en.js";

// Labels shared by the Migration > Publications pages, on top of the statuses, modes and stop reasons every area shares
export const en = {
  ...migrationEn,
  scopes: {
    ALL: "All publications",
    DATE_RANGE: "Publications between dates",
    INDIVIDUAL: "Individual publication"
  },
  sourceSystems: {
    SNL: "SNL",
    COMMON_PLATFORM: "Common Platform",
    CP_CATH: "CP-CaTH",
    PDDA: "PDDA",
    MANUAL_UPLOAD: "Manual upload",
    OTHER: "Other source systems"
  },
  recordTypes: {
    ARTEFACT: "Artefact",
    FILE: "File"
  },
  failureReasons: {
    INVALID_ARTEFACT_ID: "Artefact ID is not a valid UUID",
    LIST_TYPE_NOT_FOUND: "List type does not exist in AI CaTH",
    LOCATION_NOT_FOUND: "Location does not exist in AI CaTH",
    UNMAPPED_TYPE: "Publication type has no equivalent in AI CaTH",
    UNMAPPED_SENSITIVITY: "Sensitivity has no equivalent in AI CaTH",
    UNMAPPED_LANGUAGE: "Language has no equivalent in AI CaTH",
    INVALID_DATES: "Content or display dates are missing or invalid",
    INVALID_PAYLOAD: "Payload is not valid for its list type",
    FILE_MISSING: "File is missing in OG CaTH",
    FILE_ERROR: "File could not be read from OG CaTH",
    FILE_SIZE_MISMATCH: "File size does not match OG CaTH",
    FILE_CHECKSUM_MISMATCH: "File failed its checksum",
    FILE_LIMIT_EXCEEDED: "Files were over the migration's size limits",
    TEMP_STORAGE_LOW: "Not enough temporary storage to download the files",
    FILE_VERIFY_FAILED: "Copied file did not match the original",
    WRITE_FAILED: "Could not be saved to AI CaTH"
  },
  skipReasons: {
    ALREADY_IN_AI_CATH: "Already in AI CaTH",
    SAME_PUBLICATION_IN_AI_CATH: "AI CaTH already has this publication under another ID",
    TEST_LOCATION: "Test court in OG CaTH",
    NO_MATCH_LOCATION: "OG CaTH could not match the publication to a court",
    OG_LOCATION_NOT_IN_REFERENCE_DATA: "Court has no reference data in OG CaTH",
    TEST_PROVENANCE: "Test source system in OG CaTH",
    DEPRECATED_LIST_TYPE: "List type is no longer used",
    LIST_TYPE_NOT_VIEWABLE: "AI CaTH has no page for this list type",
    ADDITIONAL_PDF_NOT_SUPPORTED: "Welsh PDF (_cy.pdf) not migrated: AI CaTH has nowhere to keep a second PDF for a publication",
    NOT_IN_OG_CATH: "OG CaTH has no copy of this file; AI CaTH can generate it",
    ARTEFACT_NOT_MIGRATED: "Publication was not migrated"
  },
  transformReasons: {
    COP_COURT_ROOM_NAME: "Missing court room name added (blank)",
    IAC_SESSION_CHANNEL: "Missing session channel added (empty)",
    CASE_URN: "Missing case URN added (blank)",
    MAGS_STANDARD_DATE_OF_BIRTH: "Date of birth changed from DD/MM/YYYY to YYYY-MM-DD",
    MAGS_STANDARD_ORGANISATION_NAME: "Line breaks removed from organisation name",
    SJP_PRESS_DOCUMENT_VERSION: "Document version removed",
    SJP_PUBLIC_MINIMISE: "Forename and postcode reduced to initial and outward district letters",
    MAGS_PUBLIC_ADULT_SESSIONS: "Sessions, blocks and cases grouped the way AI CaTH expects",
    VENUE_PLATFORM: "venue/platform renamed to venuePlatform",
    SSCS_RESPONDENT: "fta/respondent renamed to respondent",
    COA_CIVIL_DAILY_HEARINGS: "hearingList renamed to dailyHearings",
    LONDON_ADMIN_MAIN_HEARINGS: "londonAdministrativeCourt renamed to mainHearings",
    TIME_WHITESPACE: "Spaces removed from the start of hearing times",
    DATE_WHITESPACE: "Spaces removed from around dates"
  },
  csvHeadings: {
    artefactId: "OG CaTH artefact ID",
    recordType: "Record type",
    fileName: "File name",
    reason: "Reason",
    change: "Change",
    detail: "Detail"
  },
  sourceTimedOut: "OG CaTH took too long to answer. It may be busy counting a large number of publications. Try again in a few minutes.",
  allSourceSystems: "all source systems",
  includingExpired: "including expired",
  sourceSystemsText: (systems: string) => `source systems: ${systems}`,
  formatSize: (bytes: number) => formatSize(bytes, ["bytes", "KB", "MB", "GB", "TB"])
};
