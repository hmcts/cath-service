import { describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import { describeReverseUserMigrationOptions, REVERSE_USERS_AREA } from "./area.js";

describe("REVERSE_USERS_AREA", () => {
  it("should label failures and skips from the reverse locale, with the AI CaTH user ID heading", () => {
    // Act
    const labels = REVERSE_USERS_AREA.labels(en);

    // Assert
    expect(labels.userIdHeading).toBe("AI CaTH user ID");
    expect(labels.failureReasons.OG_ACCOUNT_DUPLICATED).toBe("OG CaTH has more than one account for this sign-in");
    expect(labels.skipReasons.ADMIN_ACCOUNT).toBe("Admin account (created by OG CaTH at sign-in)");
  });

  it("should order its reasons as the locale lists them, with every reason labelled", () => {
    expect(REVERSE_USERS_AREA.failureReasonOrder).toEqual(Object.keys(en.reverseUsers.failureReasons));
    expect(REVERSE_USERS_AREA.skipReasonOrder).toEqual(Object.keys(en.reverseUsers.skipReasons));
    expect(REVERSE_USERS_AREA.failureReasonOrder).not.toContain("EMAIL_CONFLICT");
  });

  it.each([
    { options: { scope: "ALL" }, expected: "All records" },
    {
      options: { scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31" },
      expected: "Records created or changed between dates: 1 January 2001 to 31 January 2001"
    },
    { options: { scope: "NONSENSE" }, expected: "" }
  ])("should describe $options", ({ options, expected }) => {
    expect(describeReverseUserMigrationOptions(options, en)).toBe(expected);
  });

  it("should describe the options in Welsh", () => {
    expect(describeReverseUserMigrationOptions({ scope: "ALL" }, cy)).toBe(cy.reverseUsers.scopes.ALL);
  });
});
