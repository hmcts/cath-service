import { describe, expect, it } from "vitest";
import { DATA_TYPES } from "./model.js";
import { type CleanupCriteriaInput, validateCleanupCriteria } from "./validation.js";

const KNOWN_SOURCE_SYSTEMS = ["MANUAL_UPLOAD", "SNL"];

function validate(input: CleanupCriteriaInput) {
  return validateCleanupCriteria(input, KNOWN_SOURCE_SYSTEMS);
}

function errorCodes(input: CleanupCriteriaInput) {
  const result = validate(input);
  return result.isValid ? [] : result.errors.map((error) => `${error.field}:${error.code}`);
}

describe("validateCleanupCriteria", () => {
  describe("prefix", () => {
    it("should return valid criteria with every data type when only a prefix is given", () => {
      // Act
      const result = validate({ prefix: "  E2E_123_  " });

      // Assert
      expect(result).toEqual({
        isValid: true,
        criteria: { prefix: "E2E_123_", dataTypes: [...DATA_TYPES], createdFrom: undefined, createdTo: undefined, sourceSystems: [] }
      });
    });

    it.each([undefined, "", "   ", 42])("should require a prefix when it is %s", (prefix) => {
      // Act & Assert
      expect(errorCodes({ prefix })).toEqual(["prefix:prefix-required"]);
    });

    it("should reject a prefix shorter than 5 characters after trimming", () => {
      // Act & Assert
      expect(errorCodes({ prefix: " E2E_ " })).toEqual(["prefix:prefix-too-short"]);
    });

    it("should reject a prefix longer than 100 characters", () => {
      // Act & Assert
      expect(errorCodes({ prefix: "A".repeat(101) })).toEqual(["prefix:prefix-too-long"]);
    });

    it.each(["E2E_%_test", "E2E 123 x", "E2E_1;DROP", "E2E\\_abc"])(
      "should reject a prefix with characters outside letters, numbers, hyphens and underscores: %s",
      (prefix) => {
        // Act & Assert
        expect(errorCodes({ prefix })).toEqual(["prefix:prefix-invalid-characters"]);
      }
    );

    it("should accept hyphens and underscores", () => {
      // Act & Assert
      expect(validate({ prefix: "E2E-123_abc" }).isValid).toBe(true);
    });
  });

  describe("data types", () => {
    it("should accept a single data type submitted as a string", () => {
      // Act
      const result = validate({ prefix: "E2E_123_", dataTypes: "users" });

      // Assert
      expect(result.isValid && result.criteria.dataTypes).toEqual(["users"]);
    });

    it("should keep the selected data types in deletion order", () => {
      // Act
      const result = validate({ prefix: "E2E_123_", dataTypes: ["regions", "artefacts", "users"] });

      // Assert
      expect(result.isValid && result.criteria.dataTypes).toEqual(["artefacts", "users", "regions"]);
    });

    it("should reject an unknown data type", () => {
      // Act & Assert
      expect(errorCodes({ prefix: "E2E_123_", dataTypes: ["users", "auditLogs"] })).toEqual(["dataTypes:data-type-invalid"]);
    });
  });

  describe("created date range", () => {
    it("should return ISO calendar dates when both dates are real", () => {
      // Act
      const result = validate({
        prefix: "E2E_123_",
        createdFrom: { day: "1", month: "2", year: "2026" },
        createdTo: { day: "29", month: "2", year: "2028" }
      });

      // Assert
      expect(result.isValid && [result.criteria.createdFrom, result.criteria.createdTo]).toEqual(["2026-02-01", "2028-02-29"]);
    });

    it("should allow the same date for from and to", () => {
      // Act & Assert
      expect(
        validate({ prefix: "E2E_123_", createdFrom: { day: "5", month: "5", year: "2026" }, createdTo: { day: "05", month: "05", year: "2026" } }).isValid
      ).toBe(true);
    });

    it("should treat blank date parts as no date", () => {
      // Act
      const result = validate({ prefix: "E2E_123_", createdFrom: { day: " ", month: "", year: "" } });

      // Assert
      expect(result.isValid && result.criteria.createdFrom).toBeUndefined();
    });

    it.each([
      { day: "31", month: "2", year: "2026" },
      { day: "1", month: "13", year: "2026" },
      { day: "1", month: "", year: "2026" },
      { day: "a", month: "1", year: "2026" },
      { day: "1", month: "1", year: "26" }
    ])("should reject a created from date that is not real: $day/$month/$year", (createdFrom) => {
      // Act & Assert
      expect(errorCodes({ prefix: "E2E_123_", createdFrom })).toEqual(["createdFrom:created-from-invalid"]);
    });

    it("should reject a created to date that is not real", () => {
      // Act & Assert
      expect(errorCodes({ prefix: "E2E_123_", createdTo: { day: "30", month: "2", year: "2026" } })).toEqual(["createdTo:created-to-invalid"]);
    });

    it("should reject a created from date after the created to date", () => {
      // Act & Assert
      expect(
        errorCodes({ prefix: "E2E_123_", createdFrom: { day: "2", month: "1", year: "2026" }, createdTo: { day: "1", month: "1", year: "2026" } })
      ).toEqual(["createdFrom:created-from-after-to"]);
    });
  });

  describe("source systems", () => {
    it("should accept known source systems when locations and list types are not selected", () => {
      // Act
      const result = validate({ prefix: "E2E_123_", dataTypes: ["artefacts"], sourceSystems: ["SNL", "MANUAL_UPLOAD"] });

      // Assert
      expect(result.isValid && result.criteria.sourceSystems).toEqual(["SNL", "MANUAL_UPLOAD"]);
    });

    it("should reject a source system that is not in the known list", () => {
      // Act & Assert
      expect(errorCodes({ prefix: "E2E_123_", dataTypes: ["artefacts"], sourceSystems: ["CP_CATH"] })).toEqual(["sourceSystems:source-system-invalid"]);
    });

    it.each([["locations"], ["listTypes"]])("should reject a source system combined with %s", (dataType) => {
      // Act & Assert
      expect(errorCodes({ prefix: "E2E_123_", dataTypes: ["artefacts", dataType], sourceSystems: "SNL" })).toEqual([
        "sourceSystems:source-system-with-parents"
      ]);
    });

    it("should reject a source system when no data type is selected, because that means every data type", () => {
      // Act & Assert
      expect(errorCodes({ prefix: "E2E_123_", sourceSystems: "SNL" })).toEqual(["sourceSystems:source-system-with-parents"]);
    });
  });

  it("should return every error at once", () => {
    // Act & Assert
    expect(errorCodes({ prefix: "", dataTypes: "nope", createdTo: { day: "x" }, sourceSystems: "PIP" })).toEqual([
      "prefix:prefix-required",
      "dataTypes:data-type-invalid",
      "createdTo:created-to-invalid",
      "sourceSystems:source-system-invalid"
    ]);
  });
});
