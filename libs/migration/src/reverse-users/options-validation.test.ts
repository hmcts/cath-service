import { describe, expect, it } from "vitest";
import { parseReverseUserMigrationOptions, type ReverseOptionsMessages, toSelectionWindow, validateReverseUserMigrationOptions } from "./options-validation.js";

const dateMessages = (name: string) => ({
  required: `Enter ${name}`,
  missingParts: (parts: string[]) => `${name} must include a ${parts.join(" and ")}`,
  invalid: `${name} must be a real date`,
  future: `${name} must be today or in the past`
});

const MESSAGES: ReverseOptionsMessages = {
  scopeRequired: "Select which records you want to migrate",
  changedFrom: dateMessages("from"),
  changedTo: dateMessages("to"),
  fromAfterTo: "from must be before to"
};
const TODAY = new Date("2026-12-01T12:00:00Z");

function dateRange(from: [string, string, string], to: [string, string, string]) {
  return {
    scope: "DATE_RANGE",
    "changedFrom-day": from[0],
    "changedFrom-month": from[1],
    "changedFrom-year": from[2],
    "changedTo-day": to[0],
    "changedTo-month": to[1],
    "changedTo-year": to[2]
  };
}

describe("validateReverseUserMigrationOptions", () => {
  it("should accept all records", () => {
    expect(validateReverseUserMigrationOptions({ scope: "ALL" }, MESSAGES, TODAY)).toEqual({ kind: "valid", options: { scope: "ALL" } });
  });

  it.each([{}, { scope: "INDIVIDUAL" }, null])("should ask for a scope when given %o", (body) => {
    expect(validateReverseUserMigrationOptions(body, MESSAGES, TODAY)).toEqual({
      kind: "invalid",
      errors: [{ text: MESSAGES.scopeRequired, href: "#scope" }],
      fieldErrors: { scope: { text: MESSAGES.scopeRequired, highlight: [] } }
    });
  });

  it("should accept a date range as ISO dates", () => {
    expect(validateReverseUserMigrationOptions(dateRange(["1", "1", "2001"], ["31", "1", "2001"]), MESSAGES, TODAY)).toEqual({
      kind: "valid",
      options: { scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31" }
    });
  });

  it("should link the error summary to the first missing part and highlight only it", () => {
    // Act
    const result = validateReverseUserMigrationOptions(dateRange(["1", "", "2001"], ["31", "1", "2001"]), MESSAGES, TODAY);

    // Assert
    expect(result).toEqual({
      kind: "invalid",
      errors: [{ text: "from must include a month", href: "#changedFrom-month" }],
      fieldErrors: { changedFrom: { text: "from must include a month", highlight: ["month"] } }
    });
  });

  it("should report both dates when both are missing", () => {
    // Act
    const result = validateReverseUserMigrationOptions({ scope: "DATE_RANGE" }, MESSAGES, TODAY);

    // Assert
    expect(result.kind === "invalid" && result.errors).toEqual([
      { text: "Enter from", href: "#changedFrom-day" },
      { text: "Enter to", href: "#changedTo-day" }
    ]);
  });

  it.each([
    { name: "an unreal date", from: ["31", "2", "2001"], text: "from must be a real date" },
    { name: "a future date", from: ["2", "12", "2026"], text: "from must be today or in the past" }
  ] as const)("should reject $name", ({ from, text }) => {
    // Act
    const result = validateReverseUserMigrationOptions(dateRange([...from], ["1", "12", "2026"]), MESSAGES, TODAY);

    // Assert
    expect(result.kind === "invalid" && result.errors).toContainEqual({ text, href: "#changedFrom-day" });
  });

  it("should reject From after To on the From field", () => {
    expect(validateReverseUserMigrationOptions(dateRange(["2", "1", "2001"], ["1", "1", "2001"]), MESSAGES, TODAY)).toEqual({
      kind: "invalid",
      errors: [{ text: MESSAGES.fromAfterTo, href: "#changedFrom-day" }],
      fieldErrors: { changedFrom: { text: MESSAGES.fromAfterTo, highlight: ["day", "month", "year"] } }
    });
  });
});

describe("parseReverseUserMigrationOptions", () => {
  it("should rebuild the options with only their own keys", () => {
    expect(parseReverseUserMigrationOptions({ scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31", extra: 1 })).toEqual({
      scope: "DATE_RANGE",
      changedFrom: "2001-01-01",
      changedTo: "2001-01-31"
    });
    expect(parseReverseUserMigrationOptions({ scope: "ALL", changedFrom: "2001-01-01" })).toEqual({ scope: "ALL" });
  });

  it.each([null, "ALL", { scope: "DATE_RANGE", changedFrom: "1 Jan" }, { scope: "INDIVIDUAL" }])("should treat %o as unreadable", (value) => {
    expect(parseReverseUserMigrationOptions(value)).toBeUndefined();
  });
});

describe("toSelectionWindow", () => {
  it("should have no window for all records", () => {
    expect(toSelectionWindow({ scope: "ALL" })).toBeUndefined();
  });

  it("should run from London midnight on From to London midnight after To, in winter (GMT)", () => {
    expect(toSelectionWindow({ scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31" })).toEqual({
      from: new Date("2001-01-01T00:00:00Z"),
      before: new Date("2001-02-01T00:00:00Z")
    });
  });

  it("should use British Summer Time in summer", () => {
    expect(toSelectionWindow({ scope: "DATE_RANGE", changedFrom: "2026-07-01", changedTo: "2026-07-01" })).toEqual({
      from: new Date("2026-06-30T23:00:00Z"),
      before: new Date("2026-07-01T23:00:00Z")
    });
  });

  it("should handle the days the clocks change", () => {
    expect(toSelectionWindow({ scope: "DATE_RANGE", changedFrom: "2026-03-29", changedTo: "2026-10-25" })).toEqual({
      from: new Date("2026-03-29T00:00:00Z"),
      before: new Date("2026-10-26T00:00:00Z")
    });
    expect(toSelectionWindow({ scope: "DATE_RANGE", changedFrom: "2026-10-25", changedTo: "2026-10-25" })?.from).toEqual(new Date("2026-10-24T23:00:00Z"));
  });
});
