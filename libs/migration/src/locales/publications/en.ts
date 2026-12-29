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
    CP_CATH: "Crime Portal",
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
  csvHeadings: {
    artefactId: "OG CaTH artefact ID",
    recordType: "Record type",
    fileName: "File name",
    reason: "Reason",
    detail: "Detail"
  },
  workbookHeadings: {
    sheetPublications: "Publications",
    sheetLocations: "Locations",
    locationId: "Location ID",
    locationName: "Location name",
    listType: "List type",
    listTypeName: "List type name",
    provenance: "Source system",
    type: "Publication type",
    sensitivity: "Sensitivity",
    language: "Language",
    flatFile: "Flat file",
    contentDate: "Content date",
    displayFrom: "Display from",
    displayTo: "Display to",
    publications: "Publications",
    listTypes: "List types",
    yes: "Yes",
    no: "No"
  },
  sourceTimedOut: "OG CaTH took too long to answer. It may be busy counting a large number of publications. Try again in a few minutes.",
  allSourceSystems: "all source systems",
  includingExpired: "including expired",
  sourceSystemsText: (systems: string) => `source systems: ${systems}`,
  // Each language shows the court's own name in that language
  courtText: (court: { locationName: string; locationWelshName: string }) => `court: ${court.locationName}`,
  formatSize: (bytes: number) => formatSize(bytes, ["bytes", "KB", "MB", "GB", "TB"])
};
