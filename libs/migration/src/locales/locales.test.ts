import { describe, expect, it } from "vitest";
import { REVERSE_FAILURE_REASON, REVERSE_SKIP_REASON } from "../reverse-users/mapping.js";
import { STOP_REASON } from "../run/run-lifecycle.js";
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

  it("should label the date range in each language", () => {
    expect(en.dateRange("1 May 2026", "2 May 2026")).toBe("1 May 2026 to 2 May 2026");
    expect(cy.dateRange("1 Mai 2026", "2 Mai 2026")).toBe("1 Mai 2026 i 2 Mai 2026");
  });

  it("should label every reverse users skip and failure reason, with no EMAIL_CONFLICT or OG_ACCOUNT_NOT_VERIFIED", () => {
    expect(Object.keys(en.reverseUsers.skipReasons)).toEqual(Object.values(REVERSE_SKIP_REASON));
    expect(Object.keys(en.reverseUsers.failureReasons)).toEqual(Object.values(REVERSE_FAILURE_REASON));
    expect(en.reverseUsers.failureReasons).not.toHaveProperty("EMAIL_CONFLICT");
    // Every OG CaTH admin signs in through SSO, which a reverse-migrated user never matches
    expect(en.reverseUsers.failureReasons).not.toHaveProperty("OG_ACCOUNT_NOT_VERIFIED");
    expect(en.reverseUsers.skipReasons.ADMIN_ACCOUNT).toBe("Admin account (created by OG CaTH at sign-in)");
  });

  it("should label every stop reason, the reverse requester check included", () => {
    expect(Object.keys(en.stopReasons)).toEqual(Object.values(STOP_REASON));
    expect(en.stopReasons.REQUESTER_NOT_OG_ADMIN).toBe("Your account is not in OG CaTH, or is not an admin there. Sign in to OG CaTH, then run this again.");
  });

  it("should keep OG CaTH in capitals when naming a reverse users run", () => {
    expect(en.alreadyRunning("REVERSE_USERS", "admin@example.com", "now")).toBe(
      "A migration of users back to OG CaTH is already in progress, started by admin@example.com at now."
    );
  });
});
