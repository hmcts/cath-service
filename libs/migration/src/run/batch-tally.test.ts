import { describe, expect, it } from "vitest";
import { addCounts, addSkipCounts, countUser, emptyCounts, sumSkipCounts } from "./batch-tally.js";

describe("batch-tally", () => {
  describe("countUser", () => {
    it("should count a skipped user once under its reason, and sum the subscription skips into the skipped tally", () => {
      // Act
      const counts = countUser(
        { kind: "skipped", reason: "ALREADY_IN_AI_CATH" },
        { migrated: 2, failed: 1, skips: { NON_EMAIL_CHANNEL: 1, ALREADY_IN_AI_CATH: 3 } }
      );

      // Assert
      expect(counts).toEqual({
        tallies: { USER: { migrated: 0, skipped: 1, failed: 0 }, SUBSCRIPTION: { migrated: 2, skipped: 4, failed: 1 } },
        skips: { USER: { ALREADY_IN_AI_CATH: 1 }, SUBSCRIPTION: { NON_EMAIL_CHANNEL: 1, ALREADY_IN_AI_CATH: 3 } }
      });
    });

    it.each([{ kind: "migrated" as const }, { kind: "failed" as const }])("should record no user skip reason for a $kind user", (user) => {
      // Act
      const counts = countUser(user, {});

      // Assert
      expect(counts.tallies.USER).toEqual({ migrated: user.kind === "migrated" ? 1 : 0, skipped: 0, failed: user.kind === "failed" ? 1 : 0 });
      expect(counts.skips).toEqual({ USER: {}, SUBSCRIPTION: {} });
      expect(counts.tallies.SUBSCRIPTION).toEqual({ migrated: 0, skipped: 0, failed: 0 });
    });

    it("should leave out a reason with no subscriptions", () => {
      expect(countUser({ kind: "skipped", reason: "THIRD_PARTY" }, { skips: { THIRD_PARTY: 0 } }).skips.SUBSCRIPTION).toEqual({});
    });
  });

  it("should add counts and skip reasons, keeping the skipped tallies equal to the reason totals", () => {
    // Arrange
    const first = countUser({ kind: "skipped", reason: "THIRD_PARTY" }, { skips: { THIRD_PARTY: 2 } });
    const second = countUser({ kind: "failed" }, { skips: { USER_NOT_MIGRATED: 1 } });

    // Act
    const total = addCounts(addCounts(emptyCounts(), first), second);

    // Assert
    expect(total.skips).toEqual({ USER: { THIRD_PARTY: 1 }, SUBSCRIPTION: { THIRD_PARTY: 2, USER_NOT_MIGRATED: 1 } });
    expect(total.tallies.USER.skipped).toBe(sumSkipCounts(total.skips.USER));
    expect(total.tallies.SUBSCRIPTION.skipped).toBe(sumSkipCounts(total.skips.SUBSCRIPTION));
  });

  it("should add skip counts without changing either input", () => {
    // Arrange
    const total = { THIRD_PARTY: 1 };

    // Act
    const sum = addSkipCounts(total, { THIRD_PARTY: 2, ALREADY_IN_AI_CATH: 0, NON_EMAIL_CHANNEL: 1 });

    // Assert
    expect(sum).toEqual({ THIRD_PARTY: 3, NON_EMAIL_CHANNEL: 1 });
    expect(total).toEqual({ THIRD_PARTY: 1 });
  });
});
