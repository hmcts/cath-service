import { formatSize } from "../../publications/size-formatting.js";
import { cy as migrationCy } from "../cy.js";

export const cy = {
  ...migrationCy,
  scopes: {
    ALL: "[WELSH TRANSLATION REQUIRED: 'All publications']",
    DATE_RANGE: "[WELSH TRANSLATION REQUIRED: 'Publications between dates']",
    INDIVIDUAL: "[WELSH TRANSLATION REQUIRED: 'Individual publication']"
  },
  sourceSystems: {
    SNL: "SNL",
    COMMON_PLATFORM: "Common Platform",
    CP_CATH: "CP-CaTH",
    PDDA: "PDDA",
    MANUAL_UPLOAD: "[WELSH TRANSLATION REQUIRED: 'Manual upload']",
    OTHER: "[WELSH TRANSLATION REQUIRED: 'Other source systems']"
  },
  recordTypes: {
    ARTEFACT: "[WELSH TRANSLATION REQUIRED: 'Artefact']",
    FILE: "[WELSH TRANSLATION REQUIRED: 'File']"
  },
  failureReasons: {
    INVALID_ARTEFACT_ID: "[WELSH TRANSLATION REQUIRED: 'Artefact ID is not a valid UUID']",
    LIST_TYPE_NOT_FOUND: "[WELSH TRANSLATION REQUIRED: 'List type does not exist in AI CaTH']",
    LOCATION_NOT_FOUND: "[WELSH TRANSLATION REQUIRED: 'Location does not exist in AI CaTH']",
    UNMAPPED_TYPE: "[WELSH TRANSLATION REQUIRED: 'Publication type has no equivalent in AI CaTH']",
    UNMAPPED_SENSITIVITY: "[WELSH TRANSLATION REQUIRED: 'Sensitivity has no equivalent in AI CaTH']",
    UNMAPPED_LANGUAGE: "[WELSH TRANSLATION REQUIRED: 'Language has no equivalent in AI CaTH']",
    INVALID_DATES: "[WELSH TRANSLATION REQUIRED: 'Content or display dates are missing or invalid']",
    INVALID_PAYLOAD: "[WELSH TRANSLATION REQUIRED: 'Payload is not valid for its list type']",
    FILE_MISSING: "[WELSH TRANSLATION REQUIRED: 'File is missing in OG CaTH']",
    FILE_ERROR: "[WELSH TRANSLATION REQUIRED: 'File could not be read from OG CaTH']",
    FILE_SIZE_MISMATCH: "[WELSH TRANSLATION REQUIRED: 'File size does not match OG CaTH']",
    FILE_CHECKSUM_MISMATCH: "[WELSH TRANSLATION REQUIRED: 'File failed its checksum']",
    FILE_LIMIT_EXCEEDED: "[WELSH TRANSLATION REQUIRED: 'Files were over the migration's size limits']",
    TEMP_STORAGE_LOW: "[WELSH TRANSLATION REQUIRED: 'Not enough temporary storage to download the files']",
    FILE_VERIFY_FAILED: "[WELSH TRANSLATION REQUIRED: 'Copied file did not match the original']",
    WRITE_FAILED: "[WELSH TRANSLATION REQUIRED: 'Could not be saved to AI CaTH']"
  },
  skipReasons: {
    ALREADY_IN_AI_CATH: "[WELSH TRANSLATION REQUIRED: 'Already in AI CaTH']",
    SAME_PUBLICATION_IN_AI_CATH: "[WELSH TRANSLATION REQUIRED: 'AI CaTH already has this publication under another ID']",
    TEST_LOCATION: "[WELSH TRANSLATION REQUIRED: 'Test court in OG CaTH']",
    NO_MATCH_LOCATION: "[WELSH TRANSLATION REQUIRED: 'OG CaTH could not match the publication to a court']",
    OG_LOCATION_NOT_IN_REFERENCE_DATA: "[WELSH TRANSLATION REQUIRED: 'Court has no reference data in OG CaTH']",
    TEST_PROVENANCE: "[WELSH TRANSLATION REQUIRED: 'Test source system in OG CaTH']",
    DEPRECATED_LIST_TYPE: "[WELSH TRANSLATION REQUIRED: 'List type is no longer used']",
    LIST_TYPE_NOT_VIEWABLE: "[WELSH TRANSLATION REQUIRED: 'AI CaTH has no page for this list type']",
    ADDITIONAL_PDF_NOT_SUPPORTED:
      "[WELSH TRANSLATION REQUIRED: 'Welsh PDF (_cy.pdf) not migrated: AI CaTH has nowhere to keep a second PDF for a publication']",
    NOT_IN_OG_CATH: "[WELSH TRANSLATION REQUIRED: 'OG CaTH has no copy of this file; AI CaTH can generate it']",
    ARTEFACT_NOT_MIGRATED: "[WELSH TRANSLATION REQUIRED: 'Publication was not migrated']"
  },
  transformReasons: {
    COP_COURT_ROOM_NAME: "[WELSH TRANSLATION REQUIRED: 'Missing court room name added (blank)']",
    IAC_SESSION_CHANNEL: "[WELSH TRANSLATION REQUIRED: 'Missing session channel added (empty)']",
    CASE_URN: "[WELSH TRANSLATION REQUIRED: 'Missing case URN added (blank)']",
    MAGS_STANDARD_DATE_OF_BIRTH: "[WELSH TRANSLATION REQUIRED: 'Date of birth changed from DD/MM/YYYY to YYYY-MM-DD']",
    MAGS_STANDARD_ORGANISATION_NAME: "[WELSH TRANSLATION REQUIRED: 'Line breaks removed from organisation name']",
    SJP_PRESS_DOCUMENT_VERSION: "[WELSH TRANSLATION REQUIRED: 'Document version removed']",
    SJP_PUBLIC_MINIMISE: "[WELSH TRANSLATION REQUIRED: 'Forename and postcode reduced to initial and outward district letters']",
    MAGS_PUBLIC_ADULT_SESSIONS: "[WELSH TRANSLATION REQUIRED: 'Sessions, blocks and cases grouped the way AI CaTH expects']",
    VENUE_PLATFORM: "[WELSH TRANSLATION REQUIRED: 'venue/platform renamed to venuePlatform']",
    SSCS_RESPONDENT: "[WELSH TRANSLATION REQUIRED: 'fta/respondent renamed to respondent']",
    COA_CIVIL_DAILY_HEARINGS: "[WELSH TRANSLATION REQUIRED: 'hearingList renamed to dailyHearings']",
    LONDON_ADMIN_MAIN_HEARINGS: "[WELSH TRANSLATION REQUIRED: 'londonAdministrativeCourt renamed to mainHearings']",
    TIME_WHITESPACE: "[WELSH TRANSLATION REQUIRED: 'Spaces removed from the start of hearing times']",
    DATE_WHITESPACE: "[WELSH TRANSLATION REQUIRED: 'Spaces removed from around dates']"
  },
  csvHeadings: {
    artefactId: "[WELSH TRANSLATION REQUIRED: 'OG CaTH artefact ID']",
    recordType: "[WELSH TRANSLATION REQUIRED: 'Record type']",
    fileName: "[WELSH TRANSLATION REQUIRED: 'File name']",
    reason: "[WELSH TRANSLATION REQUIRED: 'Reason']",
    change: "[WELSH TRANSLATION REQUIRED: 'Change']",
    detail: "[WELSH TRANSLATION REQUIRED: 'Detail']"
  },
  sourceTimedOut:
    "[WELSH TRANSLATION REQUIRED: 'OG CaTH took too long to answer. It may be busy counting a large number of publications. Try again in a few minutes.']",
  allSourceSystems: "[WELSH TRANSLATION REQUIRED: 'all source systems']",
  includingExpired: "[WELSH TRANSLATION REQUIRED: 'including expired']",
  sourceSystemsText: (systems: string) => `[WELSH TRANSLATION REQUIRED: 'source systems']: ${systems}`,
  formatSize: (bytes: number) => formatSize(bytes, ["beit", "KB", "MB", "GB", "TB"])
};
