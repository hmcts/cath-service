import { describe, expect, it } from "vitest";
import { buildScheduledOptions } from "./scheduled-window.js";

describe("buildScheduledOptions", () => {
  it("should reach back one day before the watermark and up to today, keeping the watermark", () => {
    // Arrange
    const watermark = new Date("2026-12-02T02:00:00Z");
    const now = new Date("2026-12-03T02:00:00Z");

    // Act
    const options = buildScheduledOptions(watermark, now);

    // Assert
    expect(options).toEqual({
      scope: "DATE_RANGE",
      lastSignedInFrom: "2026-12-01",
      lastSignedInTo: "2026-12-03",
      watermark: "2026-12-02T02:00:00.000Z"
    });
  });

  it("should use the London date in summer, when a late UTC time is already the next London day", () => {
    // Arrange
    const watermark = new Date("2026-07-10T23:30:00Z");
    const now = new Date("2026-07-11T23:30:00Z");

    // Act
    const options = buildScheduledOptions(watermark, now);

    // Assert
    expect(options).toMatchObject({ lastSignedInFrom: "2026-07-10", lastSignedInTo: "2026-07-12" });
  });

  it("should use the UTC date in winter, when London is on GMT", () => {
    // Arrange
    const watermark = new Date("2026-01-10T23:30:00Z");
    const now = new Date("2026-01-11T23:30:00Z");

    // Act
    const options = buildScheduledOptions(watermark, now);

    // Assert
    expect(options).toMatchObject({ lastSignedInFrom: "2026-01-09", lastSignedInTo: "2026-01-11" });
  });

  it("should still reach back a full London day when the watermark is late on the day the clocks go back", () => {
    // Arrange
    const watermark = new Date("2026-10-25T23:30:00Z");
    const now = new Date("2026-10-26T23:30:00Z");

    // Act
    const options = buildScheduledOptions(watermark, now);

    // Assert
    expect(options).toMatchObject({ lastSignedInFrom: "2026-10-24", lastSignedInTo: "2026-10-26" });
  });

  it("should reach back across a month boundary", () => {
    // Arrange
    const watermark = new Date("2026-03-01T02:00:00Z");
    const now = new Date("2026-03-02T02:00:00Z");

    // Act
    const options = buildScheduledOptions(watermark, now);

    // Assert
    expect(options).toMatchObject({ lastSignedInFrom: "2026-02-28", lastSignedInTo: "2026-03-02" });
  });

  it("should cover the whole gap when the job has not run successfully for weeks", () => {
    // Arrange
    const watermark = new Date("2026-11-01T02:00:00Z");
    const now = new Date("2026-12-03T02:00:00Z");

    // Act
    const options = buildScheduledOptions(watermark, now);

    // Assert
    expect(options).toMatchObject({ lastSignedInFrom: "2026-10-31", lastSignedInTo: "2026-12-03" });
  });
});
