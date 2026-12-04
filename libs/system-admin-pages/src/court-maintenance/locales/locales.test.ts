import { describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

function collectKeys(value: object, prefix = ""): string[] {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return child && typeof child === "object" ? collectKeys(child, path) : [path];
  });
}

function collectStrings(value: object): string[] {
  return Object.values(value).flatMap((child) => {
    if (typeof child === "string") return [child];
    if (child && typeof child === "object") return collectStrings(child);
    return [];
  });
}

describe("court maintenance locales", () => {
  it("should have the same keys in English and Welsh at every level", () => {
    // Act & Assert
    expect(collectKeys(cy).sort()).toEqual(collectKeys(en).sort());
  });

  // The locale middleware spreads this content into the template context, where `errors` is the error summary list
  it("should not use the errors key, which would collide with the template's errors variable", () => {
    // Assert
    expect(en).not.toHaveProperty("errors");
    expect(cy).not.toHaveProperty("errors");
  });

  it("should mark every Welsh string as needing translation", () => {
    // Act
    const untranslated = collectStrings(cy).filter((text) => !text.startsWith("[WELSH TRANSLATION REQUIRED:"));

    // Assert
    expect(untranslated).toEqual([]);
  });

  it("should resolve the parameterised messages in both languages", () => {
    // Arrange
    const params = { locationId: 390, courtName: "Cardiff Court" };
    const enMessage = en.errorMessages.locationIdInUse;
    const cyMessage = cy.errorMessages.locationIdInUse;

    // Act & Assert
    expect(typeof enMessage === "function" && enMessage(params)).toBe("Location ID 390 is already used by Cardiff Court");
    expect(typeof cyMessage === "function" && cyMessage(params)).toContain("Location ID 390 is already used by Cardiff Court");
    expect(en.details.locationIdHint(389)).toBe("The highest location ID in use is 389");
    expect(cy.provenance.removeLabel("SNL", "1")).toContain("Remove SNL reference 1");
  });

  it("should never render undefined from a parameterised error message, even without params", () => {
    // Arrange
    const rendered = [en, cy].flatMap((locale) =>
      Object.values(locale.errorMessages).map((message) => (typeof message === "function" ? message({}) : message))
    );

    // Act
    const withUndefined = rendered.filter((text) => text.includes("undefined"));

    // Assert
    expect(withUndefined).toEqual([]);
  });
});
