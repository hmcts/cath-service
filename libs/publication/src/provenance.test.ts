import { provenanceLabelsCy, provenanceLabelsEn } from "@hmcts/list-types-common/provenance-labels";
import { describe, expect, it } from "vitest";
import { PROVENANCE_LABELS, Provenance } from "./provenance.js";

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

  it("should label SNL as SNL", () => {
    expect(PROVENANCE_LABELS[Provenance.SNL]).toBe("SNL");
  });

  it("should use the shared English provenance labels as its single source", () => {
    expect(PROVENANCE_LABELS).toEqual(provenanceLabelsEn);
  });

  it("should have all provenance values in labels", () => {
    const provenanceValues = Object.values(Provenance);
    for (const value of provenanceValues) {
      expect(PROVENANCE_LABELS[value]).toBeDefined();
    }
  });

  it("should have a Welsh label for every provenance value", () => {
    const welshLabels: Record<string, string> = provenanceLabelsCy;
    for (const value of Object.values(Provenance)) {
      expect(welshLabels[value]).toBeDefined();
    }
  });

  it("should never label any provenance as CP-CaTH", () => {
    expect(Object.values(PROVENANCE_LABELS)).not.toContain("CP-CaTH");
    expect(Object.values(provenanceLabelsCy)).not.toContain("CP-CaTH");
  });
});
