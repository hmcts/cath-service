import { describe, expect, it } from "vitest";
import { OG_CATH_LIST_TYPES } from "./og-cath-list-types.js";

describe("OG_CATH_LIST_TYPES", () => {
  it("should hold the current pip-data-models 2.3.63 list types", () => {
    expect(OG_CATH_LIST_TYPES.has("CIVIL_DAILY_CAUSE_LIST")).toBe(true);
    expect(OG_CATH_LIST_TYPES.has("CROWN_ADVANCE_PDDA_LIST")).toBe(true);
    expect(OG_CATH_LIST_TYPES.size).toBe(82);
  });

  it.each(["CIC_DAILY_HEARING_LIST", "CROWN_DAILY_LIST", "CROWN_WARNED_PDDA_LIST"])("should leave out the deprecated %s", (name) => {
    expect(OG_CATH_LIST_TYPES.has(name)).toBe(false);
  });

  it("should leave out a name only AI CaTH uses", () => {
    expect(OG_CATH_LIST_TYPES.has("CROWN_ADVANCED_PDDA_LIST")).toBe(false);
  });
});
