import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { validatePublicationMigrationRequest } from "./court-selection.js";
import type { PublicationOptionsMessages } from "./options-validation.js";

vi.mock("@hmcts/postgres-prisma", () => ({ prisma: { location: { findFirst: vi.fn() } } }));

const DATE_MESSAGES = { required: "Enter a date", missingParts: () => "Enter a full date", invalid: "Enter a real date" };
const MESSAGES: PublicationOptionsMessages = {
  scopeRequired: "Select which publications you want to migrate",
  dateFrom: DATE_MESSAGES,
  dateTo: DATE_MESSAGES,
  fromAfterTo: "The from date must be the same as or before the to date",
  artefactIdRequired: "Enter an artefact ID",
  artefactIdFormat: "Enter an artefact ID in the correct format",
  courtNotSelected: "Select a court or tribunal from the list"
};
const OXFORD = { locationId: 240, name: "Oxford Combined Court Centre", welshName: "Llys Rhydychen" };
const OXFORD_COURT = { locationId: 240, locationName: "Oxford Combined Court Centre", locationWelshName: "Llys Rhydychen" };
const COURT_ERROR = { text: MESSAGES.courtNotSelected, href: "#court" };

describe("validatePublicationMigrationRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should leave the options for every court when no court is given", async () => {
    // Act
    const result = await validatePublicationMigrationRequest({ scope: "ALL", locationId: "", "court-display": "" }, MESSAGES);

    // Assert
    expect(result).toEqual({ kind: "valid", options: { scope: "ALL", sourceSystems: [], includeExpired: false } });
    expect(prisma.location.findFirst).not.toHaveBeenCalled();
  });

  it("should narrow the options to the court chosen from the list", async () => {
    // Arrange
    vi.mocked(prisma.location.findFirst).mockResolvedValue(OXFORD as never);

    // Act
    const result = await validatePublicationMigrationRequest({ scope: "ALL", locationId: "240", "court-display": "Oxford Combined Court Centre" }, MESSAGES);

    // Assert
    expect(prisma.location.findFirst).toHaveBeenCalledWith({ where: { locationId: 240 }, select: { locationId: true, name: true, welshName: true } });
    expect(result).toEqual({ kind: "valid", options: { scope: "ALL", sourceSystems: [], includeExpired: false, ...OXFORD_COURT } });
  });

  it("should accept an exact court name, in English or Welsh, typed without JavaScript", async () => {
    // Arrange
    vi.mocked(prisma.location.findFirst).mockResolvedValue(OXFORD as never);

    // Act
    const result = await validatePublicationMigrationRequest({ scope: "ALL", locationId: "oxford combined court centre" }, MESSAGES);

    // Assert
    expect(prisma.location.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { name: { equals: "oxford combined court centre", mode: "insensitive" } },
          { welshName: { equals: "oxford combined court centre", mode: "insensitive" } }
        ]
      },
      select: { locationId: true, name: true, welshName: true }
    });
    expect(result).toMatchObject({ kind: "valid", options: OXFORD_COURT });
  });

  it.each([
    ["a court was typed but not chosen", { locationId: "", "court-display": "Oxf" }],
    ["the chosen court is no longer in AI CaTH", { locationId: "9999", "court-display": "Old court" }]
  ])("should ask for a court from the list when %s, never selecting every court", async (_label, court) => {
    // Arrange
    vi.mocked(prisma.location.findFirst).mockResolvedValue(null);

    // Act
    const result = await validatePublicationMigrationRequest({ scope: "ALL", ...court }, MESSAGES);

    // Assert
    expect(result).toEqual({ kind: "invalid", errors: [COURT_ERROR], fieldErrors: { court: { text: COURT_ERROR.text, highlight: [] } } });
  });

  it("should report a court error with the other errors", async () => {
    // Arrange
    vi.mocked(prisma.location.findFirst).mockResolvedValue(null);

    // Act
    const result = await validatePublicationMigrationRequest({ scope: "DATE_RANGE", "court-display": "Oxf" }, MESSAGES);

    // Assert
    expect(result.kind).toBe("invalid");
    if (result.kind !== "invalid") return;
    expect(result.errors.at(-1)).toEqual(COURT_ERROR);
    expect(result.errors.length).toBeGreaterThan(1);
    expect(Object.keys(result.fieldErrors)).toEqual(expect.arrayContaining(["dateFrom", "court"]));
  });

  it("should ignore the court for an individual publication", async () => {
    // Act
    const result = await validatePublicationMigrationRequest(
      { scope: "INDIVIDUAL", artefactId: "1b2c3d4e-0000-4000-8000-000000000001", locationId: "240" },
      MESSAGES
    );

    // Assert
    expect(result).toEqual({ kind: "valid", options: { scope: "INDIVIDUAL", artefactId: "1b2c3d4e-0000-4000-8000-000000000001" } });
    expect(prisma.location.findFirst).not.toHaveBeenCalled();
  });
});
