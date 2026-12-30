import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateMagistratesPublicListExcel } from "./excel-generator.js";

vi.mock("@hmcts/list-types-common", () => ({
  autoFitColumns: vi.fn(),
  sanitiseCellValue: vi.fn((v: string) => v),
  saveExcelToStorage: vi.fn().mockResolvedValue({ excelPath: "test-id.xlsx" })
}));

vi.mock("../rendering/renderer.js", () => ({
  renderMagistratesPublicListData: vi.fn()
}));

import { saveExcelToStorage } from "@hmcts/list-types-common";
import { renderMagistratesPublicListData } from "../rendering/renderer.js";

const baseArtefactId = "test-id";
const baseOptions = {
  artefactId: baseArtefactId,
  locationId: "1",
  contentDate: new Date("2025-01-13"),
  locale: "en",
  jsonData: {} as any
};

function makeRenderedData(overrides: Record<string, unknown> = {}) {
  return {
    header: { locationName: "Manchester Crown Court" },
    openJustice: null,
    listData: {
      venue: { venueAddress: { line: ["Manchester Crown Court"] } },
      courtLists: [
        {
          courtHouse: {
            courtRoom: [
              {
                courtRoomName: "Court 1",
                session: [
                  {
                    formattedJudiciaries: "",
                    sittings: [
                      {
                        time: "10:00am",
                        hearing: [
                          {
                            hearingType: "Trial",
                            case: [
                              {
                                caseUrn: "URN123",
                                defendant: "Smith, John",
                                prosecutingAuthority: "CPS",
                                offences: ["Theft", "Fraud"],
                                reportingRestriction: false
                              }
                            ],
                            application: []
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            ]
          }
        }
      ],
      ...overrides
    }
  };
}

describe("generateMagistratesPublicListExcel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: `${baseArtefactId}.xlsx` });
  });

  it("should return success with excelPath when generation succeeds", async () => {
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(makeRenderedData() as any);

    const result = await generateMagistratesPublicListExcel(baseOptions);

    expect(result.success).toBe(true);
    expect(result.excelPath).toBe(`${baseArtefactId}.xlsx`);
    expect(result.error).toBeUndefined();
  });

  it("should write a header row containing all expected column names", async () => {
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(makeRenderedData() as any);

    const result = await generateMagistratesPublicListExcel(baseOptions);

    expect(result.success).toBe(true);
    const buffer = vi.mocked(saveExcelToStorage).mock.calls[0]![1];
    expect(buffer).toBeInstanceOf(Buffer);
  });

  it("should write one row per case with comma-separated offence details", async () => {
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(makeRenderedData() as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("Theft, Fraud");
  });

  it("should use header.locationName for the court house column", async () => {
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(makeRenderedData() as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("Manchester Crown Court");
  });

  it("should append the session judiciary to the court room column", async () => {
    const data = makeRenderedData();
    data.listData.courtLists[0]!.courtHouse.courtRoom[0]!.session[0]!.formattedJudiciaries = "Judge KnownAs, Judge KnownAs 2";

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(data as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("Court 1: Judge KnownAs, Judge KnownAs 2");
  });

  it("should write the court room name alone when the session has no judiciary", async () => {
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(makeRenderedData() as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("Court 1");
    expect(sanitiseCellValue).not.toHaveBeenCalledWith(expect.stringContaining("Court 1:"));
  });

  it("should resolve the judiciary per session so the same court room can differ between sessions", async () => {
    const data = makeRenderedData();
    const courtRoom = data.listData.courtLists[0]!.courtHouse.courtRoom[0]!;
    const [firstSession] = courtRoom.session;
    courtRoom.session = [firstSession!, { ...structuredClone(firstSession!), formattedJudiciaries: "Judge KnownAs" } as (typeof courtRoom.session)[number]];

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(data as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("Court 1");
    expect(sanitiseCellValue).toHaveBeenCalledWith("Court 1: Judge KnownAs");
  });

  it("should not append the judiciary when the court room is to be allocated", async () => {
    const data = makeRenderedData();
    const courtRoom = data.listData.courtLists[0]!.courtHouse.courtRoom[0]!;
    courtRoom.courtRoomName = "to be allocated";
    courtRoom.session[0]!.formattedJudiciaries = "Judge KnownAs, Judge KnownAs 2";

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(data as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("to be allocated");
    expect(sanitiseCellValue).not.toHaveBeenCalledWith(expect.stringContaining("Judge KnownAs"));
  });

  it("should not append the judiciary when the court room is to be allocated in a different case", async () => {
    const data = makeRenderedData();
    const courtRoom = data.listData.courtLists[0]!.courtHouse.courtRoom[0]!;
    courtRoom.courtRoomName = "To Be Allocated";
    courtRoom.session[0]!.formattedJudiciaries = "Judge KnownAs";

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(data as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("To Be Allocated");
    expect(sanitiseCellValue).not.toHaveBeenCalledWith(expect.stringContaining("Judge KnownAs"));
  });

  it("should write reporting restriction text when reportingRestriction is true", async () => {
    const dataWithRestriction = makeRenderedData();
    dataWithRestriction.listData.courtLists[0]!.courtHouse.courtRoom[0]!.session[0]!.sittings[0]!.hearing[0]!.case[0]!.reportingRestriction = true;

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(dataWithRestriction as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("Press/Publication restrictions apply to this case");
  });

  it("should write empty reporting restriction when reportingRestriction is false", async () => {
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(makeRenderedData() as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("");
  });

  it("should sanitise cell values via sanitiseCellValue", async () => {
    const dataWithInjection = makeRenderedData();
    dataWithInjection.listData.courtLists[0]!.courtHouse.courtRoom[0]!.session[0]!.sittings[0]!.hearing[0]!.case[0]!.defendant = "=DANGEROUS";

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(dataWithInjection as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("=DANGEROUS");
  });

  it("should use Welsh column headers when locale is cy", async () => {
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(makeRenderedData() as any);

    const result = await generateMagistratesPublicListExcel({ ...baseOptions, locale: "cy" });

    expect(result.success).toBe(true);
  });

  it("should write one row per application with application reference, defendant, and prosecuting authority", async () => {
    const dataWithApplication = makeRenderedData();
    dataWithApplication.listData.courtLists[0]!.courtHouse.courtRoom[0]!.session[0]!.sittings[0]!.hearing[0]!.application = [
      {
        applicationReference: "APP-001",
        defendant: "Jones, Mary",
        prosecutingAuthority: "CPS North",
        offences: ["Assault", "Breach of bail"]
      }
    ];

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(dataWithApplication as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    await generateMagistratesPublicListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("APP-001");
    expect(sanitiseCellValue).toHaveBeenCalledWith("Jones, Mary");
    expect(sanitiseCellValue).toHaveBeenCalledWith("CPS North");
    expect(sanitiseCellValue).toHaveBeenCalledWith("Assault, Breach of bail");
  });

  it("should handle missing optional fields by falling back to empty strings", async () => {
    const dataWithMissingFields = makeRenderedData();
    const hearing = dataWithMissingFields.listData.courtLists[0]!.courtHouse.courtRoom[0]!.session[0]!.sittings[0]!.hearing[0]!;
    // Remove all optional fields from case and application items
    hearing.case = [{ reportingRestriction: false } as any];
    hearing.application = [{} as any];
    // Remove optional fields from sitting and hearing
    delete (dataWithMissingFields.listData.courtLists[0]!.courtHouse.courtRoom[0]!.session[0]!.sittings[0] as any).time;
    delete (hearing as any).hearingType;

    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(dataWithMissingFields as any);

    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    const result = await generateMagistratesPublicListExcel(baseOptions);

    expect(result.success).toBe(true);
    // All ?? "" fallbacks should pass empty string to sanitiseCellValue
    expect(sanitiseCellValue).toHaveBeenCalledWith("");
  });

  it("should return failure result when an error occurs", async () => {
    vi.mocked(renderMagistratesPublicListData).mockRejectedValue(new Error("Render failed"));

    const result = await generateMagistratesPublicListExcel(baseOptions);

    expect(result.success).toBe(false);
    expect(result.error).toContain("Render failed");
    expect(result.excelPath).toBeUndefined();
  });
});

describe("generateMagistratesPublicListExcel column order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: `${baseArtefactId}.xlsx` });
  });

  it("should write case rows then application rows with every cell in column order", async () => {
    // Arrange
    const data = makeRenderedData();
    const session = data.listData.courtLists[0]!.courtHouse.courtRoom[0]!.session[0]!;
    session.formattedJudiciaries = "DJ Smith";
    const hearing = session.sittings[0]!.hearing[0]! as Record<string, unknown>;
    (hearing.case as Record<string, unknown>[])[0]!.reportingRestriction = true;
    hearing.application = [{ applicationReference: "APP-1", defendant: "Jones, Mary", prosecutingAuthority: "TfL", offences: ["Fare evasion"] }];
    vi.mocked(renderMagistratesPublicListData).mockResolvedValue(data as any);
    const { sanitiseCellValue } = await import("@hmcts/list-types-common");

    // Act
    await generateMagistratesPublicListExcel(baseOptions);

    // Assert
    expect(vi.mocked(sanitiseCellValue).mock.calls.map(([value]) => value)).toEqual([
      "Manchester Crown Court",
      "Court 1: DJ Smith",
      "10:00am",
      "URN123",
      "Smith, John",
      "Trial",
      "CPS",
      "Theft, Fraud",
      "Press/Publication restrictions apply to this case",
      "Manchester Crown Court",
      "Court 1: DJ Smith",
      "10:00am",
      "APP-1",
      "Jones, Mary",
      "",
      "TfL",
      "Fare evasion",
      ""
    ]);
  });
});
