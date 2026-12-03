import { describe, expect, it } from "vitest";
import { PUBLICATION_FAILURE_REASON, PUBLICATION_RECORD_TYPES, PUBLICATION_SKIP_REASON } from "../../publications/mapping.js";
import { SOURCE_SYSTEMS } from "../../publications/options-validation.js";
import { PAYLOAD_TRANSFORM } from "../../publications/payload-transforms.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

function keyPaths(value: object, prefix = ""): string[] {
  return Object.entries(value)
    .flatMap(([key, child]) => (typeof child === "object" && child !== null ? keyPaths(child, `${prefix}${key}.`) : [`${prefix}${key}`]))
    .sort();
}

describe("publication migration locales", () => {
  it("should have the same keys at every level in English and Welsh", () => {
    expect(keyPaths(cy)).toEqual(keyPaths(en));
  });

  it("should label every failure reason, skip reason, payload transform, record type and source system", () => {
    expect(Object.keys(en.failureReasons)).toEqual(Object.values(PUBLICATION_FAILURE_REASON));
    expect(Object.keys(en.skipReasons)).toEqual(Object.values(PUBLICATION_SKIP_REASON));
    expect(Object.keys(en.transformReasons)).toEqual(Object.values(PAYLOAD_TRANSFORM));
    expect(Object.keys(en.recordTypes)).toEqual(PUBLICATION_RECORD_TYPES);
    expect(Object.keys(en.sourceSystems)).toEqual([...SOURCE_SYSTEMS]);
  });

  it("should keep the statuses and stop reasons every migration area shares", () => {
    expect(en.statuses.COMPLETED_WITH_ERRORS).toBe("Completed with errors");
    expect(en.stopReasons.THRESHOLD_EXCEEDED).toBe("Stopped: too many failures");
  });

  it("should format sizes and source systems in each language", () => {
    expect(en.formatSize(2048)).toBe("2.0 KB");
    expect(cy.formatSize(10)).toBe("10 beit");
    expect(en.sourceSystemsText("SNL, PDDA")).toBe("source systems: SNL, PDDA");
    expect(cy.sourceSystemsText("SNL")).toContain("SNL");
  });
});
