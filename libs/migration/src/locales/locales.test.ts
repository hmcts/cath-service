import { describe, expect, it } from "vitest";
import { SKIP_REASON } from "../users/mapping.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

function keyPaths(value: object, prefix = ""): string[] {
  return Object.entries(value)
    .flatMap(([key, child]) => (typeof child === "object" && child !== null ? keyPaths(child, `${prefix}${key}.`) : [`${prefix}${key}`]))
    .sort();
}

describe("migration locales", () => {
  it("should have the same keys at every level in English and Welsh", () => {
    expect(keyPaths(cy)).toEqual(keyPaths(en));
  });

  it("should label every skip reason code", () => {
    expect(Object.keys(en.skipReasons)).toEqual(Object.values(SKIP_REASON));
  });

  it("should format dates and times in the requested language", () => {
    // Arrange
    const date = new Date("2026-07-01T09:05:00Z");

    // Act & Assert
    expect(en.formatDateTime(date)).toBe("1 July 2026 at 10:05");
    expect(cy.formatDateTime(date)).toContain("Gorffennaf");
    expect(en.formatDate("2026-03-04")).toBe("4 March 2026");
    expect(cy.formatDate("2026-03-04")).toContain("Mawrth");
  });

  it("should name the running area and who started it", () => {
    expect(en.alreadyRunning("Users", "admin@example.com", "1 July 2026 at 10:05")).toBe(
      "A migration of users is already in progress, started by admin@example.com at 1 July 2026 at 10:05."
    );
    expect(cy.alreadyRunning("Users", "admin@example.com", "now")).toContain("admin@example.com");
  });

  it("should name the running area and when a scheduled run started it", () => {
    expect(en.alreadyRunningScheduled("Users", "3 December 2026 at 02:00")).toBe(
      "A scheduled migration of users is already in progress, started at 3 December 2026 at 02:00."
    );
    expect(cy.alreadyRunningScheduled("Users", "now")).toContain("now");
  });

  it("should label the date range in each language", () => {
    expect(en.dateRange("1 May 2026", "2 May 2026")).toBe("1 May 2026 to 2 May 2026");
    expect(cy.dateRange("1 Mai 2026", "2 Mai 2026")).toBe("1 Mai 2026 i 2 Mai 2026");
  });
});
