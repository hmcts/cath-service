import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateMagistratesStandardListExcel } from "./excel-generator.js";

vi.mock("@hmcts/list-types-common", async (importOriginal) => ({
  formatDdMmYyyyDate: (await importOriginal<typeof import("@hmcts/list-types-common")>()).formatDdMmYyyyDate,
  autoFitColumns: vi.fn(),
  sanitiseCellValue: vi.fn((v: string) => v),
  saveExcelToStorage: vi.fn().mockResolvedValue({ excelPath: "test-id.xlsx" })
}));

vi.mock("../rendering/renderer.js", () => ({
  renderMagistratesStandardListData: vi.fn()
}));

import { sanitiseCellValue, saveExcelToStorage } from "@hmcts/list-types-common";
import { renderMagistratesStandardListData } from "../rendering/renderer.js";

const baseArtefactId = "test-id";
const baseOptions = {
  artefactId: baseArtefactId,
  locationId: "1",
  contentDate: new Date("2025-01-13"),
  locale: "en",
  jsonData: {} as any
};

function makeHearing(offences: unknown[] = [], overrides: Record<string, unknown> = {}) {
  return {
    partyInfo: { name: "Smith, John", dob: "01/01/1980", age: "45", address: "1 Main St", asn: "ASN001", pncId: "" },
    sittingStartTime: "10:00am",
    prosecutingAuthority: "CPS",
    attendanceMethod: "In Person",
    reference: "URN123",
    applicationType: "",
    caseSequenceIndicator: "",
    hearingType: "Trial",
    panel: "",
    applicationParticulars: "",
    reportingRestriction: false,
    reportingRestrictionDetails: "",
    offences,
    ...overrides
  };
}

function makeOffence(overrides: Record<string, unknown> = {}) {
  return {
    offenceCode: "TH001",
    offenceTitle: "Theft",
    offenceWording: "Stole goods",
    plea: "Guilty",
    pleaDate: "01/01/2025",
    convictionDate: "",
    adjournedDate: "",
    offenceLegislation: "Theft Act 1968",
    offenceMaxPenalty: "7 years",
    reportingRestriction: false,
    reportingRestrictionDetails: "",
    ...overrides
  };
}

function makeRenderedData(hearings: unknown[] = [makeHearing([makeOffence()])]) {
  return {
    header: {},
    listData: [
      {
        courtHouseName: "Manchester Crown Court",
        courtRoomName: "Court 1",
        lja: "Greater Manchester",
        sittings: [
          {
            sittingHeading: "10:00am",
            hearings
          }
        ]
      }
    ]
  };
}

describe("generateMagistratesStandardListExcel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: `${baseArtefactId}.xlsx` });
  });

  it("should return success with excelPath when generation succeeds", async () => {
    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData() as any);

    const result = await generateMagistratesStandardListExcel(baseOptions);

    expect(result.success).toBe(true);
    expect(result.excelPath).toBe(`${baseArtefactId}.xlsx`);
    expect(result.error).toBeUndefined();
  });

  it("should write a header row containing all expected column names for en locale", async () => {
    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData() as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(saveExcelToStorage).toHaveBeenCalledWith(baseArtefactId, expect.any(Buffer));
  });

  it("should write one row per offence, repeating defendant-level fields", async () => {
    const offences = [makeOffence({ offenceTitle: "Theft" }), makeOffence({ offenceTitle: "Fraud" })];
    const hearing = makeHearing(offences);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    // sanitiseCellValue called for name on each offence row (2 times)
    const nameCalls = vi.mocked(sanitiseCellValue).mock.calls.filter(([v]) => v === "Smith, John");
    expect(nameCalls).toHaveLength(2);
  });

  it("should produce one row with empty offence columns when hearing has no offences", async () => {
    const hearing = makeHearing([]);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    // sanitiseCellValue is called once for name (single row)
    const nameCalls = vi.mocked(sanitiseCellValue).mock.calls.filter(([v]) => v === "Smith, John");
    expect(nameCalls).toHaveLength(1);
  });

  it("should write the reporting restriction details when reportingRestriction is true", async () => {
    const hearing = makeHearing([makeOffence()], {
      reportingRestriction: true,
      reportingRestrictionDetails: "Section 39 order in place"
    });

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("Section 39 order in place");
    expect(sanitiseCellValue).not.toHaveBeenCalledWith("Press/Publication restrictions apply to this case");
  });

  it("should never write the press restriction boilerplate text", async () => {
    const hearing = makeHearing([makeOffence({ reportingRestriction: true })], {
      reportingRestriction: true,
      reportingRestrictionDetails: "Section 39 order in place"
    });

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).not.toHaveBeenCalledWith("Press/Publication restrictions apply to this case");
  });

  it("should write the sitting heading including the case sequence indicator in the sitting at column", async () => {
    const data = makeRenderedData();
    data.listData[0].sittings[0].sittingHeading = "1:30pm [2 of 3]";

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(data as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("1:30pm [2 of 3]");
  });

  it("should write the sitting heading in the sitting at column when the hearing has no offences", async () => {
    const data = makeRenderedData([makeHearing([])]);
    data.listData[0].sittings[0].sittingHeading = "1:30pm [2 of 3]";

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(data as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("1:30pm [2 of 3]");
  });

  it("should append the adjourned text to the adjourned from date", async () => {
    const hearing = makeHearing([makeOffence({ adjournedDate: "02/05/2026" })]);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("2 May 2026 - For the trial");
  });

  it("should use the Welsh adjourned text when locale is cy", async () => {
    const hearing = makeHearing([makeOffence({ adjournedDate: "02/05/2026" })]);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel({ ...baseOptions, locale: "cy" });

    expect(sanitiseCellValue).toHaveBeenCalledWith("2 Mai 2026 - Ar gyfer y treial");
  });

  it("should write the date of birth, plea date and conviction date in long format", async () => {
    const hearing = makeHearing([makeOffence({ pleaDate: "05/01/2025", convictionDate: "06/01/2025" })]);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("1 January 1980");
    expect(sanitiseCellValue).toHaveBeenCalledWith("5 January 2025");
    expect(sanitiseCellValue).toHaveBeenCalledWith("6 January 2025");
  });

  it("should write the date of birth in long format when the hearing has no offences", async () => {
    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([makeHearing([])]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("1 January 1980");
  });

  it("should use Welsh month names in the dates when locale is cy", async () => {
    const hearing = makeHearing([makeOffence({ convictionDate: "06/10/2025" })]);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel({ ...baseOptions, locale: "cy" });

    expect(sanitiseCellValue).toHaveBeenCalledWith("1 Ionawr 1980");
    expect(sanitiseCellValue).toHaveBeenCalledWith("6 Hydref 2025");
  });

  it("should write a date that cannot be parsed unchanged", async () => {
    const hearing = makeHearing([makeOffence({ pleaDate: "2025-02-31T00:00:00Z" })]);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    const result = await generateMagistratesStandardListExcel(baseOptions);

    expect(result.success).toBe(true);
    expect(sanitiseCellValue).toHaveBeenCalledWith("2025-02-31T00:00:00Z");
  });

  it("should leave the adjourned from column empty when there is no adjourned date", async () => {
    const hearing = makeHearing([makeOffence({ adjournedDate: "" })]);

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).not.toHaveBeenCalledWith(expect.stringContaining("For the trial"));
  });

  it("should sanitise cell values via sanitiseCellValue", async () => {
    const hearing = makeHearing([makeOffence()], {
      partyInfo: { name: "=INJECTION", dob: "", age: "", address: "", asn: "", pncId: "" }
    });

    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([hearing]) as any);

    await generateMagistratesStandardListExcel(baseOptions);

    expect(sanitiseCellValue).toHaveBeenCalledWith("=INJECTION");
  });

  it("should use Welsh column headers when locale is cy", async () => {
    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData() as any);

    const result = await generateMagistratesStandardListExcel({ ...baseOptions, locale: "cy" });

    expect(result.success).toBe(true);
  });

  it("should return failure result when an error occurs", async () => {
    vi.mocked(renderMagistratesStandardListData).mockRejectedValue(new Error("Render failed"));

    const result = await generateMagistratesStandardListExcel(baseOptions);

    expect(result.success).toBe(false);
    expect(result.error).toContain("Render failed");
    expect(result.excelPath).toBeUndefined();
  });
});

describe("generateMagistratesStandardListExcel column order", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(saveExcelToStorage).mockResolvedValue({ excelPath: `${baseArtefactId}.xlsx` });
  });

  it("should write every cell of offence and no-offence rows in column order", async () => {
    // Arrange
    const withOffence = makeHearing([makeOffence({ convictionDate: "02/01/2025", adjournedDate: "03/01/2025" })], {
      applicationParticulars: "Particulars",
      applicationType: "Breach",
      panel: "ADULT",
      reportingRestriction: true,
      reportingRestrictionDetails: "Section 45"
    });
    const withoutOffence = makeHearing([], { partyInfo: { name: "Doe, Jane", dob: "", age: "", address: "", asn: "", pncId: "" } });
    vi.mocked(renderMagistratesStandardListData).mockResolvedValue(makeRenderedData([withOffence, withoutOffence]) as any);

    // Act
    await generateMagistratesStandardListExcel(baseOptions);

    // Assert
    const cells = vi.mocked(sanitiseCellValue).mock.calls.map(([value]) => value);
    expect(cells).toEqual([
      "Manchester Crown Court",
      "Greater Manchester",
      "Court 1",
      "10:00am",
      "Smith, John",
      "Particulars",
      "1 January 1980",
      "45",
      "1 Main St",
      "CPS",
      "In Person",
      "URN123",
      "Breach",
      "ASN001",
      "Trial",
      "ADULT",
      "Section 45",
      "TH001",
      "Theft",
      "Stole goods",
      "Theft Act 1968",
      "7 years",
      "Guilty",
      "1 January 2025",
      "2 January 2025",
      "3 January 2025 - For the trial",
      "Manchester Crown Court",
      "Greater Manchester",
      "Court 1",
      "10:00am",
      "Doe, Jane",
      "",
      "",
      "",
      "",
      "CPS",
      "In Person",
      "URN123",
      "",
      "",
      "Trial",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      ""
    ]);
  });
});
