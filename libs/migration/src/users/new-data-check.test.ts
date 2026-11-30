import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkBatch } from "./new-data-check.js";
import { findExistingUsers, findSubscriptionKeys } from "./target-queries.js";

vi.mock("./target-queries.js", () => ({
  findExistingUsers: vi.fn(),
  findSubscriptionKeys: vi.fn()
}));

const EXISTING = {
  userId: "pip-1",
  userProvenance: "PI_AAD",
  provenanceUserId: "b2c-1",
  roles: "VERIFIED",
  subscriptions: [
    { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" },
    { channel: "EMAIL", searchType: "CASE_NUMBER", searchValue: "T1" },
    { channel: "API_COURTEL", searchType: "LOCATION_ID", searchValue: "2" }
  ]
};
const NEW_USER = {
  userId: "pip-2",
  userProvenance: "CFT_IDAM",
  provenanceUserId: "idam-2",
  roles: "VERIFIED",
  subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" }]
};
const THIRD_PARTY = {
  userId: "pip-3",
  userProvenance: "THIRD_PARTY",
  provenanceUserId: "tp-3",
  roles: "GENERAL_THIRD_PARTY",
  subscriptions: [{ channel: "API_COURTEL", searchType: "LOCATION_ID", searchValue: "1" }]
};

describe("checkBatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findExistingUsers).mockResolvedValue({ userIdByProvenanceId: new Map([["b2c-1", "ai-1"]]), takenUserIds: new Set(["ai-1"]) });
    vi.mocked(findSubscriptionKeys).mockResolvedValue(new Map([["ai-1", new Set(["LOCATION_ID|1"])]]));
  });

  it("should count users and email subscriptions not yet in AI CaTH as new, ignoring third parties", async () => {
    // Act
    const result = await checkBatch([EXISTING, NEW_USER, THIRD_PARTY]);

    // Assert
    expect(findExistingUsers).toHaveBeenCalledWith(["b2c-1", "idam-2"], []);
    expect(findSubscriptionKeys).toHaveBeenCalledWith(["ai-1"]);
    expect(result).toEqual({
      tallies: { USER: { migrated: 1, skipped: 2, failed: 0 }, SUBSCRIPTION: { migrated: 2, skipped: 3, failed: 0 } },
      skips: {
        USER: { ALREADY_IN_AI_CATH: 1, THIRD_PARTY: 1 },
        SUBSCRIPTION: { ALREADY_IN_AI_CATH: 1, NON_EMAIL_CHANNEL: 1, THIRD_PARTY: 1 }
      },
      failures: [],
      processed: 3
    });
  });

  it("should count a check of only new users with no skip reasons", async () => {
    // Arrange
    vi.mocked(findExistingUsers).mockResolvedValue({ userIdByProvenanceId: new Map(), takenUserIds: new Set() });
    vi.mocked(findSubscriptionKeys).mockResolvedValue(new Map());

    // Act
    const result = await checkBatch([NEW_USER]);

    // Assert
    expect(result.tallies).toEqual({ USER: { migrated: 1, skipped: 0, failed: 0 }, SUBSCRIPTION: { migrated: 1, skipped: 0, failed: 0 } });
    expect(result.skips).toEqual({ USER: {}, SUBSCRIPTION: {} });
  });
});
