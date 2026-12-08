import { describe, expect, it } from "vitest";
import { type OptionsValidationMessages, parseUserMigrationOptions, toSourceFilter, validateUserMigrationOptions } from "./options-validation.js";

const dateMessages = (name: string) => ({
  required: `Enter the date users last signed in ${name}`,
  missingParts: (parts: string[]) => `The date users last signed in ${name} must include a ${parts.join(" and ")}`,
  invalid: `The date users last signed in ${name} must be a real date`,
  future: `The date users last signed in ${name} must be today or in the past`
});

const MESSAGES: OptionsValidationMessages = {
  scopeRequired: "Select which users you want to migrate",
  lastSignedInFrom: dateMessages("from"),
  lastSignedInTo: dateMessages("to"),
  fromAfterTo: "The date users last signed in from must be the same as or before the date users last signed in to",
  individualRequired: "Enter an email address or user ID",
  individualTooLong: "Email address or user ID must be 254 characters or fewer",
  emailFormat: "Enter an email address in the correct format, like name@example.com",
  userIdFormat: "Enter a user ID in the correct format"
};

const TODAY = new Date("2026-11-30T12:00:00Z");

function dateRange(from: [string, string, string], to: [string, string, string]) {
  return {
    scope: "DATE_RANGE",
    "lastSignedInFrom-day": from[0],
    "lastSignedInFrom-month": from[1],
    "lastSignedInFrom-year": from[2],
    "lastSignedInTo-day": to[0],
    "lastSignedInTo-month": to[1],
    "lastSignedInTo-year": to[2]
  };
}

describe("validateUserMigrationOptions", () => {
  describe("scope", () => {
    it.each([undefined, "", "EVERYONE"])("should require a scope when it is %s", (scope) => {
      expect(validateUserMigrationOptions({ scope }, MESSAGES, TODAY)).toEqual({
        kind: "invalid",
        errors: [{ text: MESSAGES.scopeRequired, href: "#scope" }],
        fieldErrors: { scope: { text: MESSAGES.scopeRequired, highlight: [] } }
      });
    });

    it("should accept all users", () => {
      expect(validateUserMigrationOptions({ scope: "ALL", individualQuery: "ignored" }, MESSAGES, TODAY)).toEqual({ kind: "valid", options: { scope: "ALL" } });
    });

    it("should treat a body that is not an object as no selection", () => {
      expect(validateUserMigrationOptions(undefined, MESSAGES, TODAY).kind).toBe("invalid");
    });
  });

  describe("date range", () => {
    it("should accept one- and two-digit days and months and output yyyy-mm-dd", () => {
      expect(validateUserMigrationOptions(dateRange(["1", "2", "2026"], ["15", "11", "2026"]), MESSAGES, TODAY)).toEqual({
        kind: "valid",
        options: { scope: "DATE_RANGE", lastSignedInFrom: "2026-02-01", lastSignedInTo: "2026-11-15" }
      });
    });

    it("should accept the same date for both, and today", () => {
      expect(validateUserMigrationOptions(dateRange(["30", "11", "2026"], ["30", "11", "2026"]), MESSAGES, TODAY)).toEqual({
        kind: "valid",
        options: { scope: "DATE_RANGE", lastSignedInFrom: "2026-11-30", lastSignedInTo: "2026-11-30" }
      });
    });

    it("should require both dates", () => {
      // Act
      const result = validateUserMigrationOptions(dateRange(["", "", ""], ["", "", ""]), MESSAGES, TODAY);

      // Assert
      expect(result).toEqual({
        kind: "invalid",
        errors: [
          { text: MESSAGES.lastSignedInFrom.required, href: "#lastSignedInFrom-day" },
          { text: MESSAGES.lastSignedInTo.required, href: "#lastSignedInTo-day" }
        ],
        fieldErrors: {
          lastSignedInFrom: { text: MESSAGES.lastSignedInFrom.required, highlight: ["day", "month", "year"] },
          lastSignedInTo: { text: MESSAGES.lastSignedInTo.required, highlight: ["day", "month", "year"] }
        }
      });
    });

    it("should name and link to the missing part of a partial date", () => {
      // Act
      const result = validateUserMigrationOptions(dateRange(["1", "", "2026"], ["2", "", ""]), MESSAGES, TODAY);

      // Assert
      expect(result).toEqual(
        expect.objectContaining({
          errors: [
            { text: "The date users last signed in from must include a month", href: "#lastSignedInFrom-month" },
            { text: "The date users last signed in to must include a month and year", href: "#lastSignedInTo-month" }
          ]
        })
      );
    });

    it.each([
      ["31", "2", "2026"],
      ["1", "13", "2026"],
      ["1", "1", "26"],
      ["1a", "1", "2026"],
      ["0", "1", "2026"]
    ])("should reject %s/%s/%s as not a real date", (day, month, year) => {
      expect(validateUserMigrationOptions(dateRange([day, month, year], ["1", "1", "2026"]), MESSAGES, TODAY)).toEqual(
        expect.objectContaining({ errors: [{ text: MESSAGES.lastSignedInFrom.invalid, href: "#lastSignedInFrom-day" }] })
      );
    });

    it("should reject a date in the future", () => {
      expect(validateUserMigrationOptions(dateRange(["1", "1", "2026"], ["1", "12", "2026"]), MESSAGES, TODAY)).toEqual(
        expect.objectContaining({ errors: [{ text: MESSAGES.lastSignedInTo.future, href: "#lastSignedInTo-day" }] })
      );
    });

    it("should judge the future by the date in London, not UTC", () => {
      // Arrange
      const justAfterMidnightInLondon = new Date("2026-07-01T23:30:00Z");

      // Act
      const result = validateUserMigrationOptions(dateRange(["2", "7", "2026"], ["2", "7", "2026"]), MESSAGES, justAfterMidnightInLondon);

      // Assert
      expect(result.kind).toBe("valid");
    });

    it("should reject From after To, linking to the From date", () => {
      expect(validateUserMigrationOptions(dateRange(["2", "3", "2026"], ["1", "3", "2026"]), MESSAGES, TODAY)).toEqual({
        kind: "invalid",
        errors: [{ text: MESSAGES.fromAfterTo, href: "#lastSignedInFrom-day" }],
        fieldErrors: { lastSignedInFrom: { text: MESSAGES.fromAfterTo, highlight: ["day", "month", "year"] } }
      });
    });
  });

  describe("individual user", () => {
    it("should accept and trim an email address", () => {
      expect(validateUserMigrationOptions({ scope: "INDIVIDUAL", individualQuery: " Person@Example.com " }, MESSAGES, TODAY)).toEqual({
        kind: "valid",
        options: { scope: "INDIVIDUAL", query: "Person@Example.com" }
      });
    });

    it("should accept a user ID", () => {
      expect(validateUserMigrationOptions({ scope: "INDIVIDUAL", individualQuery: "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a" }, MESSAGES, TODAY).kind).toBe(
        "valid"
      );
    });

    it.each([
      { query: " ", message: MESSAGES.individualRequired },
      { query: `${"a".repeat(250)}@example.com`, message: MESSAGES.individualTooLong },
      { query: "name@nodot", message: MESSAGES.emailFormat },
      { query: "12345", message: MESSAGES.userIdFormat }
    ])("should reject '$query' with '$message'", ({ query, message }) => {
      expect(validateUserMigrationOptions({ scope: "INDIVIDUAL", individualQuery: query }, MESSAGES, TODAY)).toEqual(
        expect.objectContaining({ errors: [{ text: message, href: "#individualQuery" }] })
      );
    });
  });
});

describe("toSourceFilter", () => {
  it("should pass the date range to the source", () => {
    expect(toSourceFilter({ scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-02-01" })).toEqual({
      lastSignedInFrom: "2026-01-01",
      lastSignedInTo: "2026-02-01"
    });
  });

  it("should fetch every user for all users and an individual user", () => {
    expect(toSourceFilter({ scope: "ALL" })).toEqual({});
    expect(toSourceFilter({ scope: "INDIVIDUAL", query: "a@b.com" })).toEqual({});
  });
});

describe("parseUserMigrationOptions", () => {
  it.each([{ scope: "ALL" }, { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-02-01" }, { scope: "INDIVIDUAL", query: "a@b.com" }])(
    "should read stored options $scope",
    (options) => {
      expect(parseUserMigrationOptions(options)).toEqual(options);
    }
  );

  it.each([null, "ALL", {}, { scope: "INDIVIDUAL" }, { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01" }])("should not read %j", (value) => {
    expect(parseUserMigrationOptions(value)).toBeUndefined();
  });
});
