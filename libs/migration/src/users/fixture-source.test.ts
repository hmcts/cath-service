import { describe, expect, it } from "vitest";
import { createFixtureUserSource, FIXTURE_PROVENANCE_ID_PREFIX } from "./fixture-source.js";

describe("fixture user source", () => {
  it("should return every fixture user when there is no filter, all with the E2E provenance prefix", async () => {
    // Act
    const users = await createFixtureUserSource().fetchUsers({});

    // Assert
    expect(users).toHaveLength(8);
    expect(users.every((user) => user.provenanceUserId.startsWith(FIXTURE_PROVENANCE_ID_PREFIX))).toBe(true);
  });

  it("should include the cases the mapping must handle", async () => {
    // Act
    const users = await createFixtureUserSource().fetchUsers({});
    const subscriptions = users.flatMap((user) => user.subscriptions ?? []);

    // Assert
    expect(users.some((user) => user.userProvenance === "THIRD_PARTY")).toBe(true);
    expect(users.some((user) => user.roles === "INTERNAL_SUPER_ADMIN_CTSC")).toBe(true);
    expect(users.some((user) => user.userProvenance === "SSO")).toBe(true);
    expect(users.some((user) => user.lastSignedInDate === undefined)).toBe(true);
    expect(subscriptions.some((subscription) => subscription.searchType === "LIST_TYPE")).toBe(true);
    expect(subscriptions.some((subscription) => subscription.channel === "API_COURTEL")).toBe(true);
    const emails = users.map((user) => user.email?.toLowerCase());
    expect(new Set(emails).size).toBe(emails.length - 1);
  });

  it("should filter inclusively on last signed in date", async () => {
    // Act
    const users = await createFixtureUserSource().fetchUsers({ lastSignedInFrom: "2026-01-15", lastSignedInTo: "2026-02-01" });

    // Assert
    expect(users.map((user) => user.userId)).toEqual([
      "e2e00000-0000-4000-8000-000000000001",
      "e2e00000-0000-4000-8000-000000000004",
      "e2e00000-0000-4000-8000-000000000006"
    ]);
  });

  it("should filter a user who has never signed in on their created date", async () => {
    // Act
    const users = await createFixtureUserSource().fetchUsers({ lastSignedInFrom: "2025-06-01", lastSignedInTo: "2025-06-01" });

    // Assert
    expect(users.map((user) => user.userId)).toEqual(["e2e00000-0000-4000-8000-000000000003"]);
  });

  it("should return copies, so a caller cannot change the fixture", async () => {
    // Arrange
    const source = createFixtureUserSource();
    const [first] = await source.fetchUsers({});
    first.email = "changed@example.com";

    // Act
    const [again] = await source.fetchUsers({});

    // Assert
    expect(again.email).toBe("e2e-migration-verified@test.hmcts.net");
  });
});
