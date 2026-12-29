import { describe, expect, it } from "vitest";
import { en } from "./en.js";

describe("court maintenance locales", () => {
  // The locale middleware spreads this content into the template context, where `errors` is the error summary list
  it("should not use the errors key, which would collide with the template's errors variable", () => {
    // Assert
    expect(en).not.toHaveProperty("errors");
  });

  it("should resolve the parameterised messages", () => {
    // Arrange
    const params = { locationId: 390, courtName: "Cardiff Court" };
    const message = en.errorMessages.locationIdInUse;

    // Act & Assert
    expect(typeof message === "function" && message(params)).toBe("Location ID 390 is already used by Cardiff Court");
    expect(en.details.locationIdHint(389)).toBe("The highest location ID in use is 389");
  });

  it("should never render undefined from a parameterised error message, even without params", () => {
    // Arrange
    const rendered = Object.values(en.errorMessages).map((message) => (typeof message === "function" ? message({}) : message));

    // Act
    const withUndefined = rendered.filter((text) => text.includes("undefined"));

    // Assert
    expect(withUndefined).toEqual([]);
  });
});
