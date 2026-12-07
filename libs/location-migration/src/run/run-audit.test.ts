import { describe, expect, it } from "vitest";
import { describeRunForAudit } from "./run-audit.js";

const COUNTS = { ogLocations: 300, aiLocations: 27, added: 280, changed: 5, idChanged: 10, removed: 3, unchanged: 2, notRemoved: 1 };

describe("describeRunForAudit", () => {
  it("should describe a completed run with its counts", () => {
    // Act
    const result = describeRunForAudit({ kind: "completed", runId: "run-1", isDryRun: true, counts: COUNTS, blockingIssueCount: 0 });

    // Assert
    expect(result).toBe("Run: run-1; Status: Completed; OG: 300; AI: 27; Added: 280; Changed: 5; ID changed: 10; Removed: 3; Unchanged: 2; Not removed: 1");
  });

  it("should describe a failed run with its reason and counts when there are any", () => {
    // Act & Assert
    expect(describeRunForAudit({ kind: "failed", runId: "run-2", isDryRun: false, reason: "plan-changed", counts: COUNTS })).toMatch(
      /^Run: run-2; Status: Failed; Reason: plan-changed; OG: 300;/
    );
    expect(describeRunForAudit({ kind: "failed", runId: "run-3", isDryRun: true, reason: "timeout", counts: null })).toBe(
      "Run: run-3; Status: Failed; Reason: timeout"
    );
  });

  it("should describe a rejected run with no run ID", () => {
    // Act & Assert
    expect(describeRunForAudit({ kind: "rejected", reason: "already-running" })).toBe("Status: Rejected; Reason: already-running");
  });
});
