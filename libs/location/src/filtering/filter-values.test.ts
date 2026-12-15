import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAllJurisdictions } from "../repository/queries.js";
import { resolveFilterValues } from "./filter-values.js";

vi.mock("../repository/queries.js", () => ({
  getAllJurisdictions: vi.fn(() =>
    Promise.resolve([
      { jurisdictionId: 1, name: "Civil", welshName: "Sifil" },
      { jurisdictionId: 4, name: "Tribunal", welshName: "Tribiwnlys" }
    ])
  ),
  getAllRegions: vi.fn(() =>
    Promise.resolve([
      { regionId: 1, name: "London", welshName: "Llundain" },
      { regionId: 5, name: "Wales", welshName: "Cymru" }
    ])
  ),
  getAllSubJurisdictions: vi.fn(() =>
    Promise.resolve([
      { subJurisdictionId: 1, name: "Civil Court", welshName: "Llys Sifil", jurisdictionId: 1 },
      { subJurisdictionId: 5, name: "Employment Tribunal", welshName: "Tribiwnlys Cyflogaeth", jurisdictionId: 4 }
    ])
  )
}));

describe("resolveFilterValues", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should resolve comma-separated English names to jurisdiction, sub-jurisdiction and region ids", async () => {
    // Act
    const result = await resolveFilterValues("Civil,Employment Tribunal,London", undefined);

    // Assert
    expect(result).toEqual({ jurisdictions: [1], subJurisdictions: [5], regions: [1] });
  });

  it("should resolve Welsh names case-insensitively from repeated parameters", async () => {
    // Act
    const result = await resolveFilterValues(["tribiwnlys", "Llys Sifil,cymru"], undefined);

    // Assert
    expect(result).toEqual({ jurisdictions: [4], subJurisdictions: [1], regions: [5] });
  });

  it("should remove the value named by clear", async () => {
    // Act
    const result = await resolveFilterValues("Civil,London", "London");

    // Assert
    expect(result).toEqual({ jurisdictions: [1], subJurisdictions: [], regions: [] });
  });

  it("should return no filters without querying when clear is all", async () => {
    // Act
    const result = await resolveFilterValues("Civil,London", "all");

    // Assert
    expect(result).toEqual({ jurisdictions: [], subJurisdictions: [], regions: [] });
    expect(getAllJurisdictions).not.toHaveBeenCalled();
  });

  it("should ignore missing, empty and unknown values", async () => {
    // Act
    const missing = await resolveFilterValues(undefined, undefined);
    const unknown = await resolveFilterValues(",Nowhere,", undefined);

    // Assert
    expect(missing).toEqual({ jurisdictions: [], subJurisdictions: [], regions: [] });
    expect(unknown).toEqual({ jurisdictions: [], subJurisdictions: [], regions: [] });
  });
});
