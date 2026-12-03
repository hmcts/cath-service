import { EntryChecksumError, FILE_STATUS, FILE_TYPE, type FileBundle, FileBundleError, type PublicationSource, type SourcePublication } from "./source.js";

// Every fixture artefact ID starts with this and ends in a two-digit number, so E2E cleanup (libs/test-support
// migration-publications route) can delete what a fixture run created. Keep the two in step.
export const FIXTURE_ARTEFACT_ID_PREFIX = "e2e1484a-0000-4000-8000-0000000000";

const DAY_1 = "2026-11-02T09:30:00Z";
const DAY_2 = "2026-11-03T14:15:00Z";
const DAY_3 = "2026-11-04T08:00:00Z";
const DISPLAY_FROM = "2026-01-01T00:00:00Z";
const DISPLAY_TO = "2099-12-31T23:59:59Z";
const BLOB_BASE_URL = "https://pipsa.blob.core.windows.net/artefact";

// A payload that satisfies AI CaTH's CIVIL_AND_FAMILY_DAILY_CAUSE_LIST schema
const CIVIL_AND_FAMILY_PAYLOAD = Buffer.from(
  JSON.stringify({
    document: { publicationDate: "2026-11-02T09:00:00.000Z" },
    venue: {
      venueName: "E2E Migration Court",
      venueAddress: { line: ["1 Migration Street"], postCode: "AB1 2CD" },
      venueContact: { venueTelephone: "01234567890", venueEmail: "court@example.com" }
    },
    courtLists: [
      {
        courtHouse: {
          courtHouseName: "E2E Migration Court House",
          courtRoom: [
            {
              courtRoomName: "Room 1",
              session: [
                {
                  sittings: [
                    {
                      sittingStart: "2031-01-01T09:00:00.000Z",
                      sittingEnd: "2031-01-01T17:00:00.000Z",
                      hearing: [{ hearingType: "Civil", case: [{ caseName: "E2E Migration v Fixture", caseNumber: "E2E-PUB-001" }] }]
                    }
                  ]
                }
              ]
            }
          ]
        }
      }
    ]
  })
);
// OG CaTH's INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST, which AI CaTH calls INTERIM_APPLICATIONS_DAILY_CAUSE_LIST
const INTERIM_APPLICATIONS_PAYLOAD = Buffer.from(
  JSON.stringify({
    hearingList: [
      {
        judge: "E2E Judge",
        time: "10am",
        venue: "E2E Venue",
        type: "Interim",
        caseNumber: "E2E-PUB-018",
        caseName: "E2E Migration v Fixture",
        additionalInformation: ""
      }
    ],
    openJusticeStatementDetails: [{ nameToBeDisplayed: "E2E Judge", email: "judge@example.com" }]
  })
);
// An IAC daily list from before OG CaTH required a session channel: the migration adds an empty one
const IAC_OG_PAYLOAD = Buffer.from(
  JSON.stringify({
    document: { publicationDate: "2031-01-19T09:00:00Z" },
    venue: { venueName: "E2E Venue" },
    courtLists: [
      {
        courtListName: "E2E List",
        courtHouse: {
          courtHouseName: "E2E Court House",
          courtRoom: [
            {
              courtRoomName: "Room 1",
              session: [
                {
                  sittings: [
                    {
                      sittingStart: "2031-01-19T10:00:00Z",
                      sittingEnd: "2031-01-19T11:00:00Z",
                      hearing: [{ case: [{ caseNumber: "E2E-PUB-019" }] }]
                    }
                  ]
                }
              ]
            }
          ]
        }
      }
    ]
  })
);
const PDF = Buffer.from("%PDF-1.4\n% E2E publication migration fixture\n%%EOF\n");
const EXCEL = Buffer.from("PK E2E publication migration fixture workbook");

const FIXTURES: FixturePublication[] = [
  {
    publication: artefact(1, { contentDate: "2031-01-01T00:00:00Z", sourceArtefactId: "e2e-migration-civil-and-family.json", lastReceivedDate: DAY_1 }),
    files: [json(1), pdf(1), excel(1)]
  },
  {
    publication: artefact(2, {
      listType: "CIVIL_DAILY_CAUSE_LIST",
      language: "WELSH",
      isFlatFile: true,
      contentDate: "2031-01-02T00:00:00Z",
      sourceArtefactId: "e2e-migration-flat-file.pdf",
      payload: `${BLOB_BASE_URL}/${id(2)}.pdf`,
      lastReceivedDate: DAY_1
    }),
    files: [{ fileName: `${id(2)}.pdf`, fileType: FILE_TYPE.FLAT_FILE, container: "artefact", content: PDF }]
  },
  {
    // A flat file whose name has no extension: AI CaTH takes it from the OG CaTH blob name
    publication: artefact(3, {
      provenance: "SNL",
      locationId: "2",
      listType: "CIVIL_DAILY_CAUSE_LIST",
      language: "BI_LINGUAL",
      isFlatFile: true,
      contentDate: "2031-01-03T00:00:00Z",
      sourceArtefactId: "e2e-migration-flat-file-no-extension",
      payload: `${BLOB_BASE_URL}/${id(3)}.pdf`,
      lastReceivedDate: DAY_1
    }),
    files: [{ fileName: `${id(3)}.pdf`, fileType: FILE_TYPE.FLAT_FILE, container: "artefact", content: PDF }]
  },
  {
    publication: artefact(4, {
      provenance: "COMMON_PLATFORM",
      locationId: "2",
      language: "BI_LINGUAL",
      contentDate: "2031-01-04T00:00:00Z",
      lastReceivedDate: DAY_2
    }),
    files: [json(4), pdf(4), { fileName: `${id(4)}_cy.pdf`, fileType: FILE_TYPE.ADDITIONAL_PDF, container: "publications", content: PDF }]
  },
  {
    // Expired: excluded unless the admin includes expired publications, or migrates it on its own
    publication: artefact(5, {
      contentDate: "2024-12-31T00:00:00Z",
      displayFrom: "2024-12-30T00:00:00Z",
      displayTo: "2025-01-01T00:00:00Z",
      lastReceivedDate: DAY_2
    }),
    files: [json(5)]
  },
  { publication: artefact(6, { provenance: "SNL", locationId: "NoMatch999", lastReceivedDate: DAY_2 }), files: [json(6)] },
  { publication: artefact(7, { provenance: "CP_CATH", locationId: "999999999", lastReceivedDate: DAY_2 }), files: [json(7)] },
  { publication: artefact(8, { provenance: "PDDA", listType: "E2E_UNKNOWN_LIST", lastReceivedDate: DAY_3 }), files: [json(8)] },
  { publication: artefact(9, { provenance: "PDDA", sensitivity: "INTERNAL", lastReceivedDate: DAY_3 }), files: [json(9)] },
  { publication: artefact(10, { provenance: "E2E_OTHER_SYSTEM", type: "E2E_UNKNOWN_TYPE", lastReceivedDate: DAY_3 }), files: [json(10)] },
  { publication: artefact(11, { lastReceivedDate: DAY_3 }), files: [{ ...json(11), content: Buffer.from("{ not json") }] },
  { publication: artefact(12, { provenance: "COMMON_PLATFORM", lastReceivedDate: DAY_3 }), files: [{ ...json(12), status: FILE_STATUS.NOT_FOUND }] },
  {
    // Its PDF is missing in OG CaTH: the artefact still migrates, and the PDF is reported as a file failure
    publication: artefact(13, { provenance: "CP_CATH", contentDate: "2031-01-13T00:00:00Z", lastReceivedDate: DAY_3 }),
    files: [json(13), { ...pdf(13), status: FILE_STATUS.NOT_FOUND }]
  },
  { publication: artefact(14, { provenance: "SNL", lastReceivedDate: DAY_3 }), files: [{ ...json(14), manifestSize: CIVIL_AND_FAMILY_PAYLOAD.length + 1 }] },
  { publication: artefact(15, { provenance: "SNL", lastReceivedDate: DAY_3 }), files: [{ ...json(15), isCorrupt: true }] },
  // OG CaTH's E2E test court: left out on purpose, before any other check
  { publication: artefact(16, { locationId: "999", listType: "E2E_UNKNOWN_LIST", lastReceivedDate: DAY_3 }), files: [json(16)] },
  // A general publication keeps its type
  {
    publication: artefact(17, { type: "GENERAL_PUBLICATION", contentDate: "2031-01-17T00:00:00Z", lastReceivedDate: DAY_3 }),
    files: [json(17)]
  },
  // A list type AI CaTH renamed
  {
    publication: artefact(18, { listType: "INTERIM_APPLICATIONS_CHD_DAILY_CAUSE_LIST", lastReceivedDate: DAY_3 }),
    files: [{ ...json(18), content: INTERIM_APPLICATIONS_PAYLOAD }]
  },
  // A payload transformed so AI CaTH's schema accepts it
  {
    publication: artefact(19, { listType: "IAC_DAILY_LIST", contentDate: "2031-01-19T00:00:00Z", lastReceivedDate: DAY_3 }),
    files: [{ ...json(19), content: IAC_OG_PAYLOAD }]
  }
];

export function createFixturePublicationSource(): PublicationSource {
  return {
    fetchPublications: async () => FIXTURES.map(({ publication }) => structuredClone(publication)),
    fetchPublicationFiles: async ({ from, to }) =>
      toBundle(
        FIXTURES.filter(({ publication }) => {
          const day = publication.lastReceivedDate?.slice(0, 10) ?? "";
          return day >= from && day <= to;
        })
      )
  };
}

function toBundle(fixtures: FixturePublication[]): FileBundle {
  const entries = new Map<string, FixtureFile>(fixtures.flatMap(({ files }) => files.map((file) => [`${file.container}/${file.fileName}`, file])));

  return {
    manifest: fixtures.map(({ publication, files }) => ({
      artefactId: publication.artefactId,
      files: files.map((file) => ({
        fileName: file.fileName,
        fileType: file.fileType,
        status: file.status ?? FILE_STATUS.FOUND,
        size: file.status && file.status !== FILE_STATUS.FOUND ? null : (file.manifestSize ?? file.content.length),
        path: file.status && file.status !== FILE_STATUS.FOUND ? null : `${file.container}/${file.fileName}`
      }))
    })),
    readEntry: async (path) => {
      const file = entries.get(path);
      if (!file || (file.status && file.status !== FILE_STATUS.FOUND)) throw new FileBundleError("entry not in the zip");
      if (file.isCorrupt) throw new EntryChecksumError(path);
      return Buffer.from(file.content);
    },
    dispose: async () => undefined
  };
}

function id(number: number): string {
  return `${FIXTURE_ARTEFACT_ID_PREFIX}${String(number).padStart(2, "0")}`;
}

function artefact(number: number, overrides: Partial<SourcePublication>): SourcePublication {
  return {
    artefactId: id(number),
    provenance: "MANUAL_UPLOAD",
    sourceArtefactId: null,
    type: "LIST",
    sensitivity: "PUBLIC",
    language: "ENGLISH",
    displayFrom: DISPLAY_FROM,
    displayTo: DISPLAY_TO,
    listType: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
    locationId: "1",
    contentDate: `2031-02-${String(number).padStart(2, "0")}T00:00:00Z`,
    isFlatFile: false,
    payload: `${BLOB_BASE_URL}/${id(number)}`,
    supersededCount: 0,
    payloadSize: (overrides.isFlatFile ? PDF.length : CIVIL_AND_FAMILY_PAYLOAD.length) / 1024,
    searchData: [{ caseNumber: `E2E-PUB-${String(number).padStart(3, "0")}`, caseName: "E2E Migration v Fixture" }],
    ...overrides
  };
}

function json(number: number): FixtureFile {
  return { fileName: id(number), fileType: FILE_TYPE.JSON, container: "artefact", content: CIVIL_AND_FAMILY_PAYLOAD };
}

function pdf(number: number): FixtureFile {
  return { fileName: `${id(number)}.pdf`, fileType: FILE_TYPE.PDF, container: "publications", content: PDF };
}

function excel(number: number): FixtureFile {
  return { fileName: `${id(number)}.xlsx`, fileType: FILE_TYPE.EXCEL, container: "publications", content: EXCEL };
}

interface FixturePublication {
  publication: SourcePublication;
  files: FixtureFile[];
}

interface FixtureFile {
  fileName: string;
  fileType: string;
  container: "artefact" | "publications";
  content: Buffer;
  status?: string;
  manifestSize?: number;
  isCorrupt?: boolean;
}
