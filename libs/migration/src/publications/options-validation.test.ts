import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type PublicationOptionsMessages, parsePublicationMigrationOptions, validatePublicationMigrationOptions } from "./options-validation.js";

const dateMessages = (name: string) => ({
  required: `Enter the ${name} date`,
  missingParts: (parts: string[]) => `The ${name} date must include a ${parts.join(" and ")}`,
  invalid: `The ${name} date must be a real date`
});

const MESSAGES: PublicationOptionsMessages = {
  scopeRequired: "Select which publications you want to migrate",
  dateFrom: dateMessages("from"),
  dateTo: dateMessages("to"),
  fromAfterTo: "The from date must be the same as or before the to date",
  artefactIdRequired: "Enter an artefact ID",
  artefactIdFormat: "Enter an artefact ID in the correct format",
  courtNotSelected: "Select a court or tribunal from the list"
};

const ARTEFACT_ID = "1B2C3D4E-0000-4000-8000-000000000001";

function dates(from: [string, string, string], to: [string, string, string]) {
  return {
    "dateFrom-day": from[0],
    "dateFrom-month": from[1],
    "dateFrom-year": from[2],
    "dateTo-day": to[0],
    "dateTo-month": to[1],
    "dateTo-year": to[2]
  };
}

describe("validatePublicationMigrationOptions", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it.each([undefined, null, {}, { scope: "EVERYTHING" }])("should require a scope when the body is %j", (body) => {
    // Act
    const result = validatePublicationMigrationOptions(body, MESSAGES);

    // Assert
    expect(result).toEqual({
      kind: "invalid",
      errors: [{ text: MESSAGES.scopeRequired, href: "#scope" }],
      fieldErrors: { scope: { text: MESSAGES.scopeRequired, highlight: [] } }
    });
  });

  it("should accept all publications with no source systems and expired excluded by default", () => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "ALL" }, MESSAGES);

    // Assert
    expect(result).toEqual({ kind: "valid", options: { scope: "ALL", sourceSystems: [], includeExpired: false } });
  });

  it("should read one ticked source system, or several, in the offered order", () => {
    // Act
    const one = validatePublicationMigrationOptions({ scope: "ALL", sourceSystems: "PDDA" }, MESSAGES);
    const several = validatePublicationMigrationOptions({ scope: "ALL", sourceSystems: ["OTHER", "SNL"], includeExpired: "true" }, MESSAGES);

    // Assert
    expect(one).toEqual({ kind: "valid", options: { scope: "ALL", sourceSystems: ["PDDA"], includeExpired: false } });
    expect(several).toEqual({ kind: "valid", options: { scope: "ALL", sourceSystems: ["SNL", "OTHER"], includeExpired: true } });
  });

  it("should ignore and log source systems that were not offered, without logging their values", () => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "ALL", sourceSystems: ["SNL", "<script>"] }, MESSAGES);

    // Assert
    expect(result).toEqual({ kind: "valid", options: { scope: "ALL", sourceSystems: ["SNL"], includeExpired: false } });
    expect(warnSpy).toHaveBeenCalledWith("Migrate publications ignored 1 unknown source system value(s)");
  });

  it("should accept a date range with source systems, including future dates and equal dates", () => {
    // Act
    const result = validatePublicationMigrationOptions(
      { scope: "DATE_RANGE", sourceSystems: ["SNL"], ...dates(["1", "1", "2031"], ["1", "1", "2031"]) },
      MESSAGES
    );

    // Assert
    expect(result).toEqual({
      kind: "valid",
      options: { scope: "DATE_RANGE", dateFrom: "2031-01-01", dateTo: "2031-01-01", sourceSystems: ["SNL"], includeExpired: false }
    });
  });

  it("should require both dates", () => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "DATE_RANGE" }, MESSAGES);

    // Assert
    expect(result.kind === "invalid" && result.errors).toEqual([
      { text: "Enter the from date", href: "#dateFrom-day" },
      { text: "Enter the to date", href: "#dateTo-day" }
    ]);
  });

  it("should name the missing parts and highlight only them", () => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "DATE_RANGE", ...dates(["1", "", ""], ["2", "3", "2026"]) }, MESSAGES);

    // Assert
    expect(result).toMatchObject({
      kind: "invalid",
      errors: [{ text: "The from date must include a month and year", href: "#dateFrom-month" }],
      fieldErrors: { dateFrom: { highlight: ["month", "year"] } }
    });
  });

  it.each([[["31", "2", "2026"]], [["1", "13", "2026"]], [["1", "1", "26"]], [["a", "1", "2026"]]])("should reject %j as not a real date", (from) => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "DATE_RANGE", ...dates(from as [string, string, string], ["1", "1", "2027"]) }, MESSAGES);

    // Assert
    expect(result.kind === "invalid" && result.errors).toEqual([{ text: "The from date must be a real date", href: "#dateFrom-day" }]);
  });

  it("should reject a from date after the to date", () => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "DATE_RANGE", ...dates(["2", "3", "2026"], ["1", "3", "2026"]) }, MESSAGES);

    // Assert
    expect(result).toMatchObject({ kind: "invalid", errors: [{ text: MESSAGES.fromAfterTo, href: "#dateFrom-day" }] });
  });

  it("should accept an individual artefact ID in lower case, ignoring the filters", () => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "INDIVIDUAL", artefactId: ` ${ARTEFACT_ID} `, sourceSystems: "SNL" }, MESSAGES);

    // Assert
    expect(result).toEqual({ kind: "valid", options: { scope: "INDIVIDUAL", artefactId: ARTEFACT_ID.toLowerCase() } });
  });

  it.each([
    ["", MESSAGES.artefactIdRequired],
    ["not-a-uuid", MESSAGES.artefactIdFormat]
  ])("should reject the artefact ID %j", (artefactId, message) => {
    // Act
    const result = validatePublicationMigrationOptions({ scope: "INDIVIDUAL", artefactId }, MESSAGES);

    // Assert
    expect(result).toEqual({
      kind: "invalid",
      errors: [{ text: message, href: "#artefactId" }],
      fieldErrors: { artefactId: { text: message, highlight: [] } }
    });
  });
});

describe("parsePublicationMigrationOptions", () => {
  it.each([
    [
      { scope: "ALL", sourceSystems: ["SNL"], includeExpired: true },
      { scope: "ALL", sourceSystems: ["SNL"], includeExpired: true }
    ],
    [{ scope: "ALL" }, { scope: "ALL", sourceSystems: [], includeExpired: false }],
    [
      { scope: "DATE_RANGE", dateFrom: "2026-01-01", dateTo: "2026-01-31", sourceSystems: [] },
      { scope: "DATE_RANGE", dateFrom: "2026-01-01", dateTo: "2026-01-31", sourceSystems: [], includeExpired: false }
    ],
    [
      { scope: "INDIVIDUAL", artefactId: ARTEFACT_ID },
      { scope: "INDIVIDUAL", artefactId: ARTEFACT_ID }
    ],
    [
      { scope: "ALL", locationId: 240, locationName: "Oxford Combined Court Centre", locationWelshName: "Llys Rhydychen" },
      {
        scope: "ALL",
        sourceSystems: [],
        includeExpired: false,
        locationId: 240,
        locationName: "Oxford Combined Court Centre",
        locationWelshName: "Llys Rhydychen"
      }
    ],
    [
      { scope: "ALL", locationId: "240", locationName: "Oxford Combined Court Centre" },
      { scope: "ALL", sourceSystems: [], includeExpired: false }
    ]
  ])("should read stored options %j", (value, expected) => {
    expect(parsePublicationMigrationOptions(value)).toEqual(expected);
  });

  it.each([null, "ALL", { scope: "DATE_RANGE" }, { scope: "INDIVIDUAL", artefactId: "x" }, { scope: "OTHER" }])("should treat %j as unreadable", (value) => {
    expect(parsePublicationMigrationOptions(value)).toBeUndefined();
  });
});
