import { listTypeData } from "@hmcts/list-types-common/list-type-data";
import { describe, expect, it } from "vitest";
import { locationData } from "./location-data.js";

// Guard for #1220: a court whose sub-jurisdictions are referenced by no list type
// cannot be subscribed to, and nothing else fails when that happens.
// Lives here because @hmcts/location already depends on @hmcts/list-types-common;
// move it to list-types-common once the sub-jurisdiction taxonomy is single-sourced there.

// Each entry needs a reason it legitimately has no publishable list type. Goal state is empty.
const SUB_JURISDICTIONS_WITHOUT_LIST_TYPE: ReadonlyMap<number, string> = new Map();

const referencedIds = new Set(listTypeData.flatMap((listType) => listType.subJurisdictionIds));
const declaredIds = new Set(locationData.subJurisdictions.map((subJurisdiction) => subJurisdiction.subJurisdictionId));

describe("sub-jurisdiction coverage", () => {
  it("should only reference sub-jurisdictions that exist in the taxonomy", () => {
    // Arrange
    const danglingReferences = listTypeData.flatMap((listType) =>
      listType.subJurisdictionIds.filter((id) => !declaredIds.has(id)).map((id) => `${listType.name} -> ${id}`)
    );

    // Act & Assert
    expect(danglingReferences).toEqual([]);
  });

  it("should reference every sub-jurisdiction from at least one list type unless allow-listed", () => {
    // Arrange
    const uncoveredIds = [...declaredIds].filter((id) => !referencedIds.has(id) && !SUB_JURISDICTIONS_WITHOUT_LIST_TYPE.has(id));

    // Act & Assert
    expect(uncoveredIds).toEqual([]);
  });

  it("should not allow-list a sub-jurisdiction that is now covered or no longer exists", () => {
    // Arrange
    const staleEntries = [...SUB_JURISDICTIONS_WITHOUT_LIST_TYPE.keys()].filter((id) => referencedIds.has(id) || !declaredIds.has(id));

    // Act & Assert
    expect(staleEntries).toEqual([]);
  });

  it("should resolve every fixture location to at least one list type", () => {
    // Arrange
    const unsubscribableLocations = locationData.locations
      .filter((location) => !location.subJurisdictions.some((id) => referencedIds.has(id)))
      .map((location) => location.name);

    // Act & Assert
    expect(unsubscribableLocations).toEqual([]);
  });
});
