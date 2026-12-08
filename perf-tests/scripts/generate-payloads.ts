import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PayloadShape, PayloadSpec } from "../src/payload-shapes.js";

const CASES_PER_SITTING = 10;
const SITTINGS_PER_ROOM = 5;
const FIRST_SITTING_HOUR = 9;
// Sizing a payload by bytes starts from this many cases to measure the bytes one case costs
const SIZING_SAMPLE_CASES = 500;
const PUBLICATION_DATE = "2026-01-01T09:00:00.000Z";

const BUILDERS: Record<string, (cases: number) => unknown> = {
  CIVIL_AND_FAMILY_DAILY_CAUSE_LIST: buildCivilAndFamilyList,
  CROWN_FIRM_PDDA_LIST: buildCrownFirmPddaList,
  MAGISTRATES_PUBLIC_LIST: buildMagistratesPublicList
};

export async function writePayloads(shapes: readonly PayloadShape[], resourcesFolder: string): Promise<void> {
  for (const shape of shapes) {
    const target = path.join(resourcesFolder, shape.file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, buildPayload(shape));
  }
}

function buildPayload(shape: PayloadShape): Buffer {
  if (shape.format === "flat-file") {
    return buildPdf("targetBytes" in shape.spec ? shape.spec.targetBytes : 0);
  }

  const builder = BUILDERS[shape.listType];
  if (!builder) {
    throw new Error(`No payload builder for list type ${shape.listType}`);
  }
  return Buffer.from(JSON.stringify(builder(caseCount(shape.spec, builder))));
}

function caseCount(spec: PayloadSpec, builder: (cases: number) => unknown): number {
  if ("cases" in spec) return spec.cases;

  const bytesPerCase = JSON.stringify(builder(SIZING_SAMPLE_CASES)).length / SIZING_SAMPLE_CASES;
  return Math.ceil(spec.targetBytes / bytesPerCase);
}

function buildCivilAndFamilyList(cases: number) {
  return {
    document: { publicationDate: PUBLICATION_DATE },
    venue: {
      venueName: "Perf Test Court",
      venueAddress: { line: ["1 Perf Street"], town: "Perfton", postCode: "PF1 1AA" },
      venueContact: { venueTelephone: "01234567890", venueEmail: "perf.court@example.com" }
    },
    courtLists: [
      {
        courtHouse: {
          courtHouseName: "Perf Test Court House",
          courtRoom: courtRooms(cases, {
            roomName: "Room",
            judge: "District Judge Perf",
            sitting: (hour) => ({ sittingStart: hourOfRunDay(hour), sittingEnd: hourOfRunDay(hour + 1), channel: ["In person"] }),
            hearing: (n) => ({
              hearingType: "Directions hearing",
              case: [
                {
                  caseName: `Applicant ${n} v Respondent ${n}`,
                  caseNumber: `PF${pad(n, 8)}`,
                  caseType: "Civil",
                  party: [
                    { partyRole: "APPLICANT_PETITIONER", individualDetails: { individualForenames: "Alex", individualSurname: `Applicant${n}` } },
                    { partyRole: "RESPONDENT", individualDetails: { individualForenames: "Sam", individualSurname: `Respondent${n}` } }
                  ]
                }
              ]
            })
          })
        }
      }
    ]
  };
}

function buildCrownFirmPddaList(cases: number) {
  const courtHouse = { CourtHouseType: "Crown Court", CourtHouseCode: 1001, CourtHouseName: "Perf Crown Court" };
  return {
    FirmList: {
      DocumentID: { UniqueID: "CFPL-PERF-001", DocumentType: "crown_firm_pdda_list" },
      ListHeader: { StartDate: "2026-01-01", PublishedTime: PUBLICATION_DATE, Version: "1.0" },
      CrownCourt: courtHouse,
      CourtLists: [
        {
          SittingDate: "2026-01-01",
          CourtHouse: courtHouse,
          Sittings: chunk(range(cases), CASES_PER_SITTING).map((sittingCases, sitting) => ({
            CourtRoomNumber: sitting + 1,
            Judiciary: { Judge: { CitizenNameSurname: "Perf" } },
            Hearings: sittingCases.map((n, index) => ({
              HearingSequenceNumber: index + 1,
              HearingDetails: { HearingDescription: "Trial" },
              CaseNumber: `T${pad(n, 8)}`,
              CaseNumberCaTH: `C${pad(n, 8)}`,
              Prosecution: {
                Advocate: { PersonalDetails: { Name: { CitizenNameSurname: "Prosecutor" }, IsMasked: "no" } },
                ProsecutingOrganisation: { OrganisationName: "Crown Prosecution Service" }
              },
              CommittingCourt: { CourtHouseType: "Magistrates Court", CourtHouseCode: 2001, CourtHouseName: "Perf Magistrates Court" },
              Defendants: [
                {
                  PersonalDetails: { Name: { CitizenNameSurname: `Defendant${n}` }, IsMasked: "no" },
                  Charges: [{ OffenceStatement: "Theft contrary to section 1 of the Theft Act 1968" }]
                }
              ]
            }))
          }))
        }
      ]
    }
  };
}

function buildMagistratesPublicList(cases: number) {
  return {
    document: { publicationDate: PUBLICATION_DATE },
    venue: { venueAddress: { line: ["1 Perf Street"], postCode: "PF1 1AA" } },
    courtLists: [
      {
        courtHouse: {
          courtHouseName: "Perf Magistrates Court",
          courtRoom: courtRooms(cases, {
            roomName: "Courtroom",
            judge: "Magistrate Perf",
            sitting: (hour) => ({ sittingStart: hourOfRunDay(hour) }),
            hearing: (n) => ({
              hearingType: "First hearing",
              case: [
                {
                  caseUrn: `PF${pad(n, 8)}`,
                  party: [
                    { partyRole: "PROSECUTING_AUTHORITY", organisationDetails: { organisationName: "Crown Prosecution Service" } },
                    {
                      partyRole: "DEFENDANT",
                      subject: true,
                      individualDetails: { individualForenames: "Jo", individualSurname: `Defendant${n}` },
                      offence: [{ offenceTitle: "Perf offence" }]
                    }
                  ]
                }
              ]
            })
          })
        }
      }
    ]
  };
}

// The civil and family and the magistrates public schemas share the courtRoom → session → sittings → hearing tree
function courtRooms(cases: number, template: CourtRoomTemplate) {
  return chunk(range(cases), CASES_PER_SITTING * SITTINGS_PER_ROOM).map((roomCases, room) => ({
    courtRoomName: `${template.roomName} ${room + 1}`,
    session: [
      {
        judiciary: [{ johKnownAs: template.judge, isPresiding: true }],
        sittings: chunk(roomCases, CASES_PER_SITTING).map((sittingCases, sitting) => ({
          ...template.sitting(FIRST_SITTING_HOUR + sitting),
          hearing: sittingCases.map(template.hearing)
        }))
      }
    ]
  }));
}

function hourOfRunDay(hour: number): string {
  return `2026-01-01T${pad(hour, 2)}:00:00.000Z`;
}

// The flat-file route stores the file as given, so a valid PDF header and trailer padded to size is enough
function buildPdf(targetBytes: number): Buffer {
  const head = "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\n";
  const tail = "trailer << /Root 1 0 R >>\n%%EOF\n";
  const paddingLine = `%${"perf".repeat(19)}\n`;
  const paddingBytes = Math.max(0, targetBytes - head.length - tail.length);
  const padding = paddingLine.repeat(Math.ceil(paddingBytes / paddingLine.length)).slice(0, paddingBytes);
  return Buffer.from(head + padding + tail);
}

function range(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, index * size + size));
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

interface CourtRoomTemplate {
  roomName: string;
  judge: string;
  sitting: (hour: number) => Record<string, unknown>;
  hearing: (caseNumber: number) => Record<string, unknown>;
}
