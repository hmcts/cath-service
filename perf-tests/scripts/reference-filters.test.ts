import { describe, expect, it, vi } from "vitest";
import { alphabeticalFilterRecord, parseNameList, resolveReferenceFilters } from "./reference-filters.js";
import type { TestSupportClient } from "./test-support-client.js";

const NAMES = { jurisdiction: "Civil", region: "North West", subJurisdictions: ["Civil Court", "Family Court"] };

function fakeClient() {
  return vi.fn(async (_method: string, endpoint: string) => {
    if (endpoint === "/jurisdictions")
      return [
        { jurisdictionId: 11, name: "Civil" },
        { jurisdictionId: 12, name: "Family" }
      ];
    if (endpoint === "/regions")
      return [
        { regionId: 21, name: "London" },
        { regionId: 24, name: "North West" }
      ];
    if (endpoint === "/sub-jurisdictions")
      return [
        { subJurisdictionId: 31, name: "Civil Court" },
        { subJurisdictionId: 32, name: "Family Court" }
      ];
    return [];
  }) as unknown as TestSupportClient & ReturnType<typeof vi.fn>;
}

describe("resolveReferenceFilters", () => {
  it("should resolve each filter name to the id it has on the environment", async () => {
    // Arrange
    const api = fakeClient();

    // Act
    const filters = await resolveReferenceFilters(api, NAMES);

    // Assert
    expect(filters).toEqual({ jurisdictionId: 11, regionId: 24, subJurisdictionIds: [31, 32] });
    expect(api).toHaveBeenCalledWith("GET", "/regions");
  });

  it("should resolve a single sub-jurisdiction to a one-element list when only one name is given", async () => {
    // Arrange
    const api = fakeClient();

    // Act
    const filters = await resolveReferenceFilters(api, { ...NAMES, subJurisdictions: ["Family Court"] });

    // Assert
    expect(filters.subJurisdictionIds).toEqual([32]);
  });

  it.each([
    ["jurisdiction", { ...NAMES, jurisdiction: "Civl" }, "No jurisdiction named 'Civl'"],
    ["region", { ...NAMES, region: "West Yorkshire" }, "No region named 'West Yorkshire'"],
    ["sub-jurisdiction", { ...NAMES, subJurisdictions: ["Civil Court", "Civil and Family"] }, "No sub-jurisdiction named 'Civil and Family'"]
  ])("should fail with the known names when the %s does not exist", async (_kind, names, message) => {
    // Arrange
    const api = fakeClient();

    // Act
    const resolving = resolveReferenceFilters(api, names);

    // Assert
    await expect(resolving).rejects.toThrow(message);
  });
});

describe("parseNameList", () => {
  it("should split a comma-separated list and trim each name", () => {
    // Act
    const names = parseNameList(" Civil Court , Family Court,", "--sub-jurisdiction");

    // Assert
    expect(names).toEqual(["Civil Court", "Family Court"]);
  });

  it("should reject an empty list", () => {
    // Act & Assert
    expect(() => parseNameList(" , ", "--sub-jurisdiction")).toThrow("--sub-jurisdiction needs at least one name");
  });
});

describe("alphabeticalFilterRecord", () => {
  it("should repeat the subJurisdiction parameter once per sub-jurisdiction", () => {
    // Act
    const record = alphabeticalFilterRecord({ jurisdictionId: 11, regionId: 24, subJurisdictionIds: [31, 32] });

    // Assert
    expect(record).toEqual({ jurisdictionId: 11, regionId: 24, subJurisdictionQuery: "subJurisdiction=31&subJurisdiction=32" });
  });

  it("should build a single subJurisdiction parameter with no separator when there is one sub-jurisdiction", () => {
    // Act
    const record = alphabeticalFilterRecord({ jurisdictionId: 11, regionId: 24, subJurisdictionIds: [31] });

    // Assert
    expect(record.subJurisdictionQuery).toBe("subJurisdiction=31");
  });
});
