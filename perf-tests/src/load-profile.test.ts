import { describe, expect, it } from "vitest";
import { resolveLoadProfile, resolvePageThresholds, resolveThresholds } from "./load-profile.js";

const CUSTOM = { profile: "custom", users: "5", rampSeconds: "60", durationSeconds: "600" };

describe("resolveLoadProfile", () => {
  it("should take users, ramp and duration from the parameters for a custom run", () => {
    // Act
    const profile = resolveLoadProfile(CUSTOM);

    // Assert
    expect(profile).toEqual({ usersPerSecond: 5, rampSeconds: 60, durationSeconds: 600 });
  });

  it("should ignore the parameters for the fixed nightly profile", () => {
    // Act
    const profile = resolveLoadProfile({ ...CUSTOM, profile: "nightly" });

    // Assert
    expect(profile).toEqual({ usersPerSecond: 2, rampSeconds: 300, durationSeconds: 1200 });
  });

  it("should accept a zero ramp", () => {
    // Act
    const profile = resolveLoadProfile({ ...CUSTOM, rampSeconds: "0" });

    // Assert
    expect(profile.rampSeconds).toBe(0);
  });

  it.each([
    ["users", "abc"],
    ["rampSeconds", "-1"],
    ["durationSeconds", ""]
  ])("should reject a %s of '%s'", (name, value) => {
    // Act & Assert
    expect(() => resolveLoadProfile({ ...CUSTOM, [name]: value })).toThrow();
  });

  it("should reject zero users", () => {
    // Act & Assert
    expect(() => resolveLoadProfile({ ...CUSTOM, users: "0" })).toThrow("users must be greater than 0");
  });

  it("should reject an unknown profile", () => {
    // Act & Assert
    expect(() => resolveLoadProfile({ ...CUSTOM, profile: "soak" })).toThrow("Unknown profile 'soak'");
  });
});

describe("resolveThresholds", () => {
  it("should parse the assertion thresholds", () => {
    // Act
    const thresholds = resolveThresholds({ maxP99Ms: "30000", maxFailedPercent: "0.5" });

    // Assert
    expect(thresholds).toEqual({ maxP99Ms: 30000, maxFailedPercent: 0.5 });
  });

  it.each([
    ["maxP99Ms", "6o000"],
    ["maxFailedPercent", ""]
  ])("should reject a %s of '%s' rather than assert against NaN", (name, value) => {
    // Act & Assert
    expect(() => resolveThresholds({ maxP99Ms: "60000", maxFailedPercent: "1", [name]: value })).toThrow(`Parameter ${name} must be a non-negative number`);
  });
});

describe("resolvePageThresholds", () => {
  const PAGE = { maxP90Ms: "2000", maxP95Ms: "2500", maxP99Ms: "2500", maxFailedPercent: "1" };

  it("should parse the p90, p95 and p99 thresholds and the failed percentage", () => {
    // Act
    const thresholds = resolvePageThresholds(PAGE);

    // Assert
    expect(thresholds).toEqual({ maxP90Ms: 2000, maxP95Ms: 2500, maxP99Ms: 2500, maxFailedPercent: 1 });
  });

  it.each([
    ["maxP90Ms", "2s"],
    ["maxP95Ms", "-1"],
    ["maxP99Ms", ""],
    ["maxFailedPercent", "x"]
  ])("should reject a %s of '%s'", (name, value) => {
    // Act & Assert
    expect(() => resolvePageThresholds({ ...PAGE, [name]: value })).toThrow(`Parameter ${name} must be a non-negative number`);
  });
});
