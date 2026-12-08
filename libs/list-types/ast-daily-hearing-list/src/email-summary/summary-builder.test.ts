import { describe, expect, it } from "vitest";
import type { AstDailyHearingList } from "../models/types.js";
import { extractCaseSummary, formatCaseSummaryForEmail } from "./summary-builder.js";

describe("extractCaseSummary", () => {
  it("should extract appellant, appealReferenceNumber, hearingTime and tribunal fields", () => {
    const hearingList: AstDailyHearingList = [
      {
        appellant: "A Smith",
        appealReferenceNumber: "AST/2025/001",
        caseType: "Section 4",
        hearingType: "Substantive",
        hearingTime: "10am",
        tribunal: "Asylum Support Tribunal",
        additionalInformation: "Remote hearing"
      }
    ];

    const result = extractCaseSummary(hearingList);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual([
      { label: "Appellant", value: "A Smith" },
      { label: "Appeal reference number", value: "AST/2025/001" },
      { label: "Hearing time", value: "10am" },
      { label: "Tribunal", value: "Asylum Support Tribunal" }
    ]);
  });

  it("should handle empty list", () => {
    expect(extractCaseSummary([])).toHaveLength(0);
  });

  it("should handle missing values with empty string", () => {
    const hearingList: AstDailyHearingList = [
      { appellant: "", appealReferenceNumber: "", caseType: "", hearingType: "", hearingTime: "", tribunal: "", additionalInformation: "" }
    ];

    const result = extractCaseSummary(hearingList);
    expect(result[0]).toEqual([
      { label: "Appellant", value: "" },
      { label: "Appeal reference number", value: "" },
      { label: "Hearing time", value: "" },
      { label: "Tribunal", value: "" }
    ]);
  });

  it("should give an empty tribunal value when a legacy hearing has no tribunal", () => {
    // Arrange
    const hearingList: AstDailyHearingList = [
      { appellant: "A Smith", appealReferenceNumber: "AST/2025/001", caseType: "", hearingType: "", hearingTime: "10am", additionalInformation: "" }
    ];

    // Act
    const result = extractCaseSummary(hearingList);

    // Assert
    expect(result[0][3]).toEqual({ label: "Tribunal", value: "" });
  });
});

describe("formatCaseSummaryForEmail", () => {
  it("should return no cases message for empty list", () => {
    expect(formatCaseSummaryForEmail([])).toBe("No cases scheduled.");
  });

  it("should format a single case summary with field labels", () => {
    const hearingList: AstDailyHearingList = [
      {
        appellant: "A Smith",
        appealReferenceNumber: "AST/2025/001",
        caseType: "Section 4",
        hearingType: "Substantive",
        hearingTime: "10am",
        tribunal: "Asylum Support Tribunal",
        additionalInformation: ""
      }
    ];
    const result = formatCaseSummaryForEmail(extractCaseSummary(hearingList));

    expect(result).toContain("Appellant - A Smith");
    expect(result).toContain("Appeal reference number - AST/2025/001");
    expect(result).toContain("Hearing time - 10am");
    expect(result).toContain("Tribunal - Asylum Support Tribunal");
  });

  it("should separate multiple cases with dividers", () => {
    const hearingList: AstDailyHearingList = [
      { appellant: "A Smith", appealReferenceNumber: "AST/2025/001", caseType: "", hearingType: "", hearingTime: "10am", additionalInformation: "" },
      { appellant: "B Jones", appealReferenceNumber: "AST/2025/002", caseType: "", hearingType: "", hearingTime: "2pm", additionalInformation: "" }
    ];
    const result = formatCaseSummaryForEmail(extractCaseSummary(hearingList));

    expect(result).toContain("Appellant - A Smith");
    expect(result).toContain("Appellant - B Jones");
    expect(result.split("---").length).toBeGreaterThan(2);
  });
});
