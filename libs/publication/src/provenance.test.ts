import { describe, expect, it } from "vitest";
import { getProvenanceLabel, PROVENANCE_LABELS, Provenance } from "./provenance.js";

describe("Provenance", () => {
  it("should have MANUAL_UPLOAD value", () => {
    expect(Provenance.MANUAL_UPLOAD).toBe("MANUAL_UPLOAD");
  });

  it("should have label for MANUAL_UPLOAD", () => {
    expect(PROVENANCE_LABELS[Provenance.MANUAL_UPLOAD]).toBe("Manual Upload");
  });

  it("should label CP_CATH as Libra", () => {
    expect(PROVENANCE_LABELS[Provenance.CP_CATH]).toBe("Libra");
  });

  it("should have all provenance values in labels", () => {
    const provenanceValues = Object.values(Provenance);
    for (const value of provenanceValues) {
      expect(PROVENANCE_LABELS[value]).toBeDefined();
    }
  });
});

describe("getProvenanceLabel", () => {
  it("should return the Welsh label for MANUAL_UPLOAD when the locale is cy", () => {
    // Act
    const result = getProvenanceLabel("MANUAL_UPLOAD", "cy");

    // Assert
    expect(result).toBe("Lanlwytho â Llaw");
  });

  it("should return the English label for MANUAL_UPLOAD when the locale is en", () => {
    // Act
    const result = getProvenanceLabel("MANUAL_UPLOAD", "en");

    // Assert
    expect(result).toBe("Manual Upload");
  });

  it.each(["en", "cy"])("should return the unchanged labels for every other provenance when the locale is %s", (locale) => {
    // Arrange
    const otherProvenances = [Provenance.SNL, Provenance.COMMON_PLATFORM, Provenance.CP_CATH, Provenance.PDDA];

    // Act
    const results = otherProvenances.map((provenance) => getProvenanceLabel(provenance, locale));

    // Assert
    expect(results).toEqual(otherProvenances.map((provenance) => PROVENANCE_LABELS[provenance]));
  });

  it("should return SNL for SNL in both locales", () => {
    // Act
    const results = [getProvenanceLabel("SNL", "en"), getProvenanceLabel("SNL", "cy")];

    // Assert
    expect(results).toEqual(["SNL", "SNL"]);
  });

  it.each(["", "fr"])("should return the English label when the locale is %j", (locale) => {
    // Act
    const result = getProvenanceLabel("MANUAL_UPLOAD", locale);

    // Assert
    expect(result).toBe("Manual Upload");
  });

  it.each(["en", "cy"])("should return the raw code for an unknown provenance when the locale is %s", (locale) => {
    // Act
    const result = getProvenanceLabel("UNKNOWN_SOURCE", locale);

    // Assert
    expect(result).toBe("UNKNOWN_SOURCE");
  });

  it.each([null, undefined, ""])("should return an empty string when the provenance is %j", (provenance) => {
    // Act
    const result = getProvenanceLabel(provenance, "cy");

    // Assert
    expect(result).toBe("");
  });

  it.each(["en", "cy"])("should return the raw code for a prototype key when the locale is %s", (locale) => {
    // Act
    const result = getProvenanceLabel("toString", locale);

    // Assert
    expect(result).toBe("toString");
  });
});
