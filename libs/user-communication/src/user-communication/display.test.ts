import { describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import { formatCommunicationType, formatLastUpdated, formatTargets, provenanceOptions, roleOptions, typeOptions } from "./display.js";

describe("user communication display", () => {
  it("should have matching English and Welsh label keys", () => {
    expect(Object.keys(cy.types).sort()).toEqual(Object.keys(en.types).sort());
    expect(Object.keys(cy.roles).sort()).toEqual(Object.keys(en.roles).sort());
    expect(Object.keys(cy.provenances).sort()).toEqual(Object.keys(en.provenances).sort());
  });

  describe("formatCommunicationType", () => {
    it("should return the English label", () => {
      expect(formatCommunicationType("VENUE", "en")).toBe(en.types.VENUE);
    });

    it("should return the Welsh label", () => {
      expect(formatCommunicationType("VENUE", "cy")).toBe(cy.types.VENUE);
    });
  });

  describe("formatTargets", () => {
    it("should label roles and provenances from content", () => {
      // Act
      const labels = formatTargets(
        [
          { kind: "role", value: "VERIFIED", isFound: true },
          { kind: "provenance", value: "CRIME_IDAM", isFound: true }
        ],
        "en"
      );

      // Assert
      expect(labels).toEqual([en.roles.VERIFIED, en.provenances.CRIME_IDAM]);
    });

    it("should show the raw code with a not found suffix for an unknown role", () => {
      // Act
      const labels = formatTargets(
        [
          { kind: "role", value: "RETIRED", isFound: false },
          { kind: "provenance", value: "OLD", isFound: false }
        ],
        "en"
      );

      // Assert
      expect(labels).toEqual(["RETIRED (not found)", "OLD (not found)"]);
    });

    it("should use English names for found locations", () => {
      // Act
      const labels = formatTargets([{ kind: "location", value: "1", name: "Court One", welshName: "Llys Un", isFound: true }], "en");

      // Assert
      expect(labels).toEqual(["Court One"]);
    });

    it("should use Welsh names for found locations when the locale is Welsh", () => {
      // Act
      const labels = formatTargets([{ kind: "subJurisdiction", value: "3", name: "Tribunal", welshName: "Tribiwnlys", isFound: true }], "cy");

      // Assert
      expect(labels).toEqual(["Tribiwnlys"]);
    });

    it("should fall back to the English name when there is no Welsh name", () => {
      // Act
      const labels = formatTargets([{ kind: "location", value: "1", name: "Court One", welshName: "", isFound: true }], "cy");

      // Assert
      expect(labels).toEqual(["Court One"]);
    });

    it("should show the raw ID with a not found suffix for an unresolved location", () => {
      // Act
      const labels = formatTargets([{ kind: "location", value: "99", isFound: false }], "cy");

      // Assert
      expect(labels).toEqual([`99 ${cy.notFoundSuffix}`]);
    });
  });

  describe("formatLastUpdated", () => {
    it("should format the date and time in UK time", () => {
      // Act
      const formatted = formatLastUpdated(new Date("2026-07-01T09:05:00Z"), "en");

      // Assert
      expect(formatted).toContain("1 July 2026");
      expect(formatted).toContain("10:05");
    });

    it("should format the date in Welsh", () => {
      // Act
      const formatted = formatLastUpdated(new Date("2026-07-01T09:05:00Z"), "cy");

      // Assert
      expect(formatted).toContain("2026");
      expect(formatted).not.toContain("July");
    });
  });

  describe("option builders", () => {
    it("should build type options in content order", () => {
      expect(typeOptions("en").map((option) => option.value)).toEqual(["ALL_USERS", "USER_ROLE", "USER_PROVENANCE", "VENUE", "JURISDICTION"]);
    });

    it("should build role options in content order", () => {
      expect(roleOptions("en")).toEqual(Object.entries(en.roles).map(([value, text]) => ({ value, text })));
    });

    it("should build Welsh provenance options", () => {
      expect(provenanceOptions("cy")).toEqual(Object.entries(cy.provenances).map(([value, text]) => ({ value, text })));
    });
  });
});
