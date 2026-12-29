import { describe, expect, it } from "vitest";
import { PUBLICATION_FAILURE_REASON, PUBLICATION_RECORD_TYPES, PUBLICATION_SKIP_REASON } from "../../publications/mapping.js";
import { SOURCE_SYSTEMS } from "../../publications/options-validation.js";
import { en } from "./en.js";

describe("publication migration locales", () => {
  it("should label every failure reason, skip reason, record type and source system", () => {
    expect(Object.keys(en.failureReasons)).toEqual(Object.values(PUBLICATION_FAILURE_REASON));
    expect(Object.keys(en.skipReasons)).toEqual(Object.values(PUBLICATION_SKIP_REASON));
    expect(Object.keys(en.recordTypes)).toEqual(PUBLICATION_RECORD_TYPES);
    expect(Object.keys(en.sourceSystems)).toEqual([...SOURCE_SYSTEMS]);
  });

  it("should keep the statuses and stop reasons every migration area shares", () => {
    expect(en.statuses.COMPLETED_WITH_ERRORS).toBe("Completed with errors");
    expect(en.stopReasons.THRESHOLD_EXCEEDED).toBe("Stopped: too many failures");
  });

  it("should format sizes and source systems", () => {
    expect(en.formatSize(2048)).toBe("2.0 KB");
    expect(en.sourceSystemsText("SNL, PDDA")).toBe("source systems: SNL, PDDA");
  });
});
