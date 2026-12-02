import { DATA_TYPES, emptyCounts } from "@hmcts/test-data-cleanup";
import { describe, expect, it, vi } from "vitest";
import { cy } from "./locales/cy.js";
import { en } from "./locales/en.js";
import { buildCountComparisonRows, buildCountRows, buildCriteriaRows, buildStatusTag, formatCalendarDate } from "./presentation.js";

vi.mock("@hmcts/publication", () => ({
  PROVENANCE_LABELS: { MANUAL_UPLOAD: "Manual Upload" }
}));

describe("test data clean-up presentation", () => {
  describe("buildCriteriaRows", () => {
    it("should summarise every criterion, showing All and Any when unfiltered", () => {
      // Act
      const rows = buildCriteriaRows({ prefix: "E2E_123_", dataTypes: [...DATA_TYPES], sourceSystems: [] }, en, "en");

      // Assert
      expect(rows.map((row) => [row.key.text, row.value.text])).toEqual([
        ["Prefix", "E2E_123_"],
        ["Data types", "All data types"],
        ["Created from", "Any"],
        ["Created to", "Any"],
        ["Source systems", "Any"]
      ]);
    });

    it("should list the selected data types, dates and labelled source systems", () => {
      // Act
      const rows = buildCriteriaRows(
        { prefix: "E2E_123_", dataTypes: ["artefacts", "users"], createdFrom: "2026-01-05", createdTo: "2026-02-01", sourceSystems: ["MANUAL_UPLOAD", "XYZ"] },
        en,
        "en"
      );

      // Assert
      expect(rows.map((row) => row.value.text)).toEqual(["E2E_123_", "Publications, Users", "5 January 2026", "1 February 2026", "Manual Upload, XYZ"]);
    });

    it("should use Welsh labels for the Welsh locale", () => {
      // Act
      const rows = buildCriteriaRows({ prefix: "E2E_123_", dataTypes: ["users"], sourceSystems: [] }, cy, "cy");

      // Assert
      expect(rows[1]).toEqual({ key: { text: cy.criteria.dataTypes }, value: { text: cy.dataTypes.users } });
    });
  });

  describe("buildCountRows", () => {
    it("should list only data types with matches, then the total", () => {
      // Act
      const rows = buildCountRows({ ...emptyCounts(), users: 2, regions: 1 }, en);

      // Assert
      expect(rows.map((row) => [row.key.text, row.value.text])).toEqual([
        ["Users", "2"],
        ["Regions", "1"],
        ["Total", "3"]
      ]);
    });

    it("should show only the total when nothing matches", () => {
      // Act & Assert
      expect(buildCountRows(emptyCounts(), en)).toEqual([{ key: { text: "Total" }, value: { text: "0" } }]);
    });
  });

  describe("buildCountComparisonRows", () => {
    it("should compare columns per data type and skip missing columns", () => {
      // Act
      const rows = buildCountComparisonRows([{ ...emptyCounts(), users: 2 }, null, { ...emptyCounts(), users: 1, artefacts: 1 }], en);

      // Assert
      expect(rows).toEqual([
        [{ text: "Publications" }, { text: "0", format: "numeric" }, { text: "1", format: "numeric" }],
        [{ text: "Users" }, { text: "2", format: "numeric" }, { text: "1", format: "numeric" }],
        [
          { text: "Total", classes: "govuk-!-font-weight-bold" },
          { text: "2", format: "numeric" },
          { text: "2", format: "numeric" }
        ]
      ]);
    });
  });

  describe("buildStatusTag", () => {
    it.each([
      ["PENDING_APPROVAL", "Pending approval", "govuk-tag--yellow"],
      ["REJECTED", "Rejected", "govuk-tag--red"],
      ["RUNNING", "Running", "govuk-tag--blue"],
      ["COMPLETED", "Completed", "govuk-tag--green"],
      ["COMPLETED_WITH_ERRORS", "Completed with errors", "govuk-tag--orange"]
    ] as const)("should show %s as text and colour", (status, text, classes) => {
      // Act & Assert
      expect(buildStatusTag(status, en)).toEqual({ text, classes });
    });
  });

  it("should format a calendar date without shifting it across time zones", () => {
    // Act & Assert
    expect(formatCalendarDate("2026-03-29", "en")).toBe("29 March 2026");
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    for (const key of ["dataTypes", "statuses", "criteria", "counts"] as const) {
      expect(Object.keys(cy[key]).sort()).toEqual(Object.keys(en[key]).sort());
    }
  });
});
