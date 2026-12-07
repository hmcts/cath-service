import { describe, expect, it } from "vitest";
import { LOCATION_TYPES, parseLocationType } from "./location-type.js";

describe("parseLocationType", () => {
  it("should list the four OG location types", () => {
    // Assert
    expect(LOCATION_TYPES).toEqual(["VENUE", "REGION", "OWNING_HEARING_LOCATION", "NATIONAL"]);
  });

  it.each([
    ["VENUE", "VENUE"],
    ["venue", "VENUE"],
    [" Region ", "REGION"],
    ["OWNING_HEARING_LOCATION", "OWNING_HEARING_LOCATION"],
    ["owning hearing location", "OWNING_HEARING_LOCATION"],
    ["national", "NATIONAL"]
  ])("should read %j as %s", (value, expected) => {
    // Act & Assert
    expect(parseLocationType(value)).toBe(expected);
  });

  it.each([["building"], [""], ["   "], [null], [undefined], ["VENUES"]])("should return null for %j", (value) => {
    // Act & Assert
    expect(parseLocationType(value)).toBeNull();
  });
});
