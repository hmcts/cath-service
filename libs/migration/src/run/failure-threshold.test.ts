import { describe, expect, it } from "vitest";
import { isThresholdExceeded } from "./failure-threshold.js";

describe("isThresholdExceeded", () => {
  it.each([
    { processedUsers: 99, failedUsers: 99, expected: false, why: "under 100 processed, the rate is not applied" },
    { processedUsers: 100, failedUsers: 10, expected: false, why: "exactly 10% does not exceed 10%" },
    { processedUsers: 100, failedUsers: 11, expected: true, why: "more than 10% of 100" },
    { processedUsers: 1000, failedUsers: 100, expected: false, why: "exactly 10% of 1000" },
    { processedUsers: 1000, failedUsers: 101, expected: true, why: "more than 10% of 1000" },
    { processedUsers: 10_000, failedUsers: 499, expected: false, why: "under 500 and under 10%" },
    { processedUsers: 10_000, failedUsers: 500, expected: true, why: "500 failed users in total" }
  ])("should return $expected when $failedUsers of $processedUsers users failed ($why)", ({ processedUsers, failedUsers, expected }) => {
    // Act
    const result = isThresholdExceeded({ processedUsers, failedUsers, isDryRun: false });

    // Assert
    expect(result).toBe(expected);
  });

  it("should never stop a dry run", () => {
    // Act
    const result = isThresholdExceeded({ processedUsers: 1000, failedUsers: 1000, isDryRun: true });

    // Assert
    expect(result).toBe(false);
  });
});
