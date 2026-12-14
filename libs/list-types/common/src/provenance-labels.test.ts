import { describe, expect, it } from "vitest";
import { provenanceLabelsCy, provenanceLabelsEn } from "./provenance-labels.js";

describe("provenance labels", () => {
  it("should have the same keys in English and Welsh", () => {
    expect(Object.keys(provenanceLabelsEn).sort()).toEqual(Object.keys(provenanceLabelsCy).sort());
  });

  it("should label CP_CATH as Libra in English", () => {
    expect(provenanceLabelsEn.CP_CATH).toBe("Libra");
  });

  it("should label CP_CATH as Libra in Welsh", () => {
    expect(provenanceLabelsCy.CP_CATH).toBe("Libra");
  });
});
