import { describe, expect, it } from "vitest";
import { SKIP_REASON } from "../users/mapping.js";
import { en } from "./en.js";

describe("migration locales", () => {
  it("should label every skip reason code", () => {
    expect(Object.keys(en.skipReasons)).toEqual(Object.values(SKIP_REASON));
  });

  it("should format dates and times in English", () => {
    // Arrange
    const date = new Date("2026-07-01T09:05:00Z");

    // Act & Assert
    expect(en.formatDateTime(date)).toBe("1 July 2026 at 10:05");
    expect(en.formatDate("2026-03-04")).toBe("4 March 2026");
  });

  it("should name the running area and who started it", () => {
    expect(en.alreadyRunning("Users", "admin@example.com", "1 July 2026 at 10:05")).toBe(
      "A migration of users is already in progress, started by admin@example.com at 1 July 2026 at 10:05."
    );
  });

  it("should label the date range", () => {
    expect(en.dateRange("1 May 2026", "2 May 2026")).toBe("1 May 2026 to 2 May 2026");
  });
});
