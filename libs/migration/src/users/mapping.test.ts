import { describe, expect, it } from "vitest";
import { mapListTypePreferences, mapSubscription, mapUser, planUser } from "./mapping.js";
import type { SourceUser } from "./source.js";

const REFERENCE = {
  locationIds: new Set([1, 2]),
  listTypeIdByName: new Map([
    ["CIVIL_DAILY_CAUSE_LIST", 11],
    ["HIDDEN_LIST", 12]
  ])
};

function buildUser(overrides: Partial<SourceUser> = {}): SourceUser {
  return {
    userId: "7F1D6C1E-0000-4000-8000-000000000001",
    userProvenance: "PI_AAD",
    provenanceUserId: "b2c-object-id",
    email: " person@example.com ",
    roles: "VERIFIED",
    forenames: "Pat",
    surname: "Person",
    createdDate: "2024-03-01T08:30:00Z",
    lastVerifiedDate: "2025-11-20T10:00:00Z",
    lastSignedInDate: "2026-01-15T09:00:00Z",
    subscriptions: [],
    ...overrides
  };
}

function buildSubscription(overrides = {}) {
  return { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1", ...overrides };
}

describe("mapUser", () => {
  it.each(["VERIFIED", "SYSTEM_ADMIN", "INTERNAL_ADMIN_CTSC", "INTERNAL_ADMIN_LOCAL"])("should map role %s unchanged", (role) => {
    expect(mapUser(buildUser({ roles: role }))).toEqual({ kind: "map", user: expect.objectContaining({ role }) });
  });

  it.each(["INTERNAL_SUPER_ADMIN_CTSC", "INTERNAL_SUPER_ADMIN_LOCAL", "SOMETHING_NEW"])("should fail role %s as UNMAPPED_ROLE", (role) => {
    expect(mapUser(buildUser({ roles: role }))).toEqual({ kind: "fail", reason: "UNMAPPED_ROLE", detail: `role ${role}` });
  });

  it.each(["GENERAL_THIRD_PARTY", "VERIFIED_THIRD_PARTY_ALL", "VERIFIED_THIRD_PARTY_CRIME_PRESS"])("should skip third-party role %s as THIRD_PARTY", (role) => {
    expect(mapUser(buildUser({ roles: role }))).toEqual({ kind: "skip", reason: "THIRD_PARTY" });
  });

  it("should skip a user with THIRD_PARTY provenance whatever the role as THIRD_PARTY", () => {
    expect(mapUser(buildUser({ userProvenance: "THIRD_PARTY", roles: "VERIFIED" }))).toEqual({ kind: "skip", reason: "THIRD_PARTY" });
  });

  it.each(["PI_AAD", "CFT_IDAM", "CRIME_IDAM", "SSO"])("should map provenance %s unchanged", (userProvenance) => {
    expect(mapUser(buildUser({ userProvenance }))).toEqual({ kind: "map", user: expect.objectContaining({ userProvenance }) });
  });

  it("should migrate an SSO admin with their OG role", () => {
    expect(mapUser(buildUser({ userProvenance: "SSO", roles: "INTERNAL_ADMIN_LOCAL" }))).toEqual({
      kind: "map",
      user: expect.objectContaining({ userProvenance: "SSO", role: "INTERNAL_ADMIN_LOCAL" })
    });
  });

  it("should fail an unknown provenance as UNMAPPED_PROVENANCE", () => {
    expect(mapUser(buildUser({ userProvenance: "OTHER" }))).toEqual({ kind: "fail", reason: "UNMAPPED_PROVENANCE", detail: "provenance OTHER" });
  });

  it.each([
    { field: "email", overrides: { email: "  " }, detail: "missing email" },
    { field: "email", overrides: { email: `${"a".repeat(250)}@example.com` }, detail: "email too long" },
    { field: "userId", overrides: { userId: undefined }, detail: "missing or invalid userId" },
    { field: "userId", overrides: { userId: "not-a-uuid" }, detail: "missing or invalid userId" },
    { field: "provenanceUserId", overrides: { provenanceUserId: " " }, detail: "missing provenanceUserId" },
    { field: "surname", overrides: { surname: "x".repeat(256) }, detail: "name too long" }
  ])("should fail as USER_INVALID when $field is $detail", ({ overrides, detail }) => {
    expect(mapUser(buildUser(overrides))).toEqual({ kind: "fail", reason: "USER_INVALID", detail });
  });

  it("should map the fields AI CaTH holds, including OG CaTH's created and last verified dates", () => {
    // Act
    const result = mapUser(buildUser());

    // Assert
    expect(result).toEqual({
      kind: "map",
      user: {
        userId: "7f1d6c1e-0000-4000-8000-000000000001",
        email: "person@example.com",
        firstName: "Pat",
        surname: "Person",
        userProvenance: "PI_AAD",
        userProvenanceId: "b2c-object-id",
        role: "VERIFIED",
        lastSignedInDate: new Date("2026-01-15T09:00:00Z"),
        createdDate: new Date("2024-03-01T08:30:00Z"),
        lastVerifiedDate: new Date("2025-11-20T10:00:00Z")
      }
    });
  });

  it("should leave out the created and last verified dates when OG CaTH has no valid value, so the column defaults apply", () => {
    // Act
    const result = mapUser(buildUser({ createdDate: undefined, lastVerifiedDate: "not a date" }));

    // Assert
    expect(result.kind).toBe("map");
    const user = result.kind === "map" ? result.user : undefined;
    expect(user).not.toHaveProperty("createdDate");
    expect(user).not.toHaveProperty("lastVerifiedDate");
  });

  it("should store no name and no last signed in date when OG CaTH has none", () => {
    expect(mapUser(buildUser({ forenames: undefined, surname: "", lastSignedInDate: "not a date" }))).toEqual({
      kind: "map",
      user: expect.objectContaining({ firstName: null, surname: null, lastSignedInDate: null })
    });
  });
});

describe("mapSubscription", () => {
  it("should map a location subscription that exists in AI CaTH", () => {
    expect(mapSubscription(buildSubscription({ searchValue: " 2 " }), REFERENCE)).toEqual({
      kind: "map",
      subscription: { searchType: "LOCATION_ID", searchValue: "2", caseName: null, caseNumber: null }
    });
  });

  it.each(["9999", "abc", "1.5"])("should fail location %s as LOCATION_NOT_FOUND", (searchValue) => {
    expect(mapSubscription(buildSubscription({ searchValue }), REFERENCE)).toEqual({ kind: "fail", reason: "LOCATION_NOT_FOUND" });
  });

  it.each([
    { searchType: "CASE_NUMBER", searchValue: "T20257", caseNumber: "T20257", caseName: undefined },
    { searchType: "CASE_NAME", searchValue: "R v Smith", caseNumber: undefined, caseName: "R v Smith" }
  ])("should carry over a $searchType subscription with its case details", (subscription) => {
    expect(mapSubscription(buildSubscription(subscription), REFERENCE)).toEqual({
      kind: "map",
      subscription: {
        searchType: subscription.searchType,
        searchValue: subscription.searchValue,
        caseNumber: subscription.caseNumber ?? null,
        caseName: subscription.caseName ?? null
      }
    });
  });

  it("should fail a LIST_TYPE subscription as UNMAPPED_SEARCH_TYPE", () => {
    expect(mapSubscription(buildSubscription({ searchType: "LIST_TYPE", searchValue: "CIVIL_DAILY_CAUSE_LIST" }), REFERENCE)).toEqual({
      kind: "fail",
      reason: "UNMAPPED_SEARCH_TYPE"
    });
  });

  it("should skip an API_COURTEL subscription as NON_EMAIL_CHANNEL", () => {
    expect(mapSubscription(buildSubscription({ channel: "API_COURTEL" }), REFERENCE)).toEqual({ kind: "skip", reason: "NON_EMAIL_CHANNEL" });
  });

  it("should carry over OG CaTH's created and last updated dates", () => {
    // Arrange
    const subscription = buildSubscription({ createdDate: "2024-03-01T08:30:00Z", lastUpdatedDate: "2025-06-10T12:00:00Z" });

    // Act
    const result = mapSubscription(subscription, REFERENCE);

    // Assert
    expect(result).toEqual({
      kind: "map",
      subscription: expect.objectContaining({ dateAdded: new Date("2024-03-01T08:30:00Z"), lastUpdatedDate: new Date("2025-06-10T12:00:00Z") })
    });
  });

  it.each([undefined, "not a date"])("should use the created date as the last updated date when OG CaTH's is %s", (lastUpdatedDate) => {
    // Arrange
    const subscription = buildSubscription({ searchType: "CASE_NUMBER", searchValue: "T20257", createdDate: "2024-03-01T08:30:00Z", lastUpdatedDate });

    // Act
    const result = mapSubscription(subscription, REFERENCE);

    // Assert
    expect(result).toEqual({
      kind: "map",
      subscription: expect.objectContaining({ dateAdded: new Date("2024-03-01T08:30:00Z"), lastUpdatedDate: new Date("2024-03-01T08:30:00Z") })
    });
  });

  it("should leave out the dates when OG CaTH has no valid value, so the column defaults apply", () => {
    // Arrange
    const subscription = buildSubscription({ createdDate: "not a date", lastUpdatedDate: undefined });

    // Act
    const result = mapSubscription(subscription, REFERENCE);

    // Assert
    expect(result.kind).toBe("map");
    const mapped = result.kind === "map" ? result.subscription : undefined;
    expect(mapped).not.toHaveProperty("dateAdded");
    expect(mapped).not.toHaveProperty("lastUpdatedDate");
  });

  it("should fail a subscription with no search value as SUBSCRIPTION_INVALID", () => {
    expect(mapSubscription(buildSubscription({ searchType: "CASE_NUMBER", searchValue: " " }), REFERENCE)).toEqual({
      kind: "fail",
      reason: "SUBSCRIPTION_INVALID"
    });
  });
});

describe("mapListTypePreferences", () => {
  it("should map list type names to IDs, including hidden ones, and languages unchanged", () => {
    expect(mapListTypePreferences({ listType: ["CIVIL_DAILY_CAUSE_LIST", "HIDDEN_LIST"], listLanguage: ["ENGLISH", "WELSH"] }, REFERENCE)).toEqual({
      listTypeIds: [11, 12],
      listLanguage: ["ENGLISH", "WELSH"],
      failures: []
    });
  });

  it("should fail an unknown list type and language on their own and keep the rest", () => {
    expect(mapListTypePreferences({ listType: ["CIVIL_DAILY_CAUSE_LIST", "DELETED_LIST"], listLanguage: ["ENGLISH", "FRENCH"] }, REFERENCE)).toEqual({
      listTypeIds: [11],
      listLanguage: ["ENGLISH"],
      failures: [
        { value: "DELETED_LIST", reason: "LIST_TYPE_NOT_FOUND" },
        { value: "FRENCH", reason: "UNMAPPED_LANGUAGE" }
      ]
    });
  });

  it("should map nothing when the user has no preferences", () => {
    expect(mapListTypePreferences(null, REFERENCE)).toEqual({ listTypeIds: [], listLanguage: [], failures: [] });
  });
});

describe("planUser", () => {
  it("should list the OG CaTH email subscriptions an AI CaTH one could match, so a re-run keeps them", () => {
    // Arrange
    const user = buildUser({
      subscriptions: [
        buildSubscription({ searchValue: "0042" }),
        buildSubscription({ searchType: "CASE_NUMBER", searchValue: " T123 " }),
        buildSubscription({ searchType: "CASE_NAME", searchValue: "Smith v Jones" }),
        buildSubscription({ searchType: "LIST_TYPE", searchValue: "CIVIL_DAILY_CAUSE_LIST" }),
        buildSubscription({ channel: "API_COURTEL", searchValue: "1" }),
        buildSubscription({ searchType: "CASE_NUMBER", searchValue: "  " })
      ]
    });

    // Act
    const plan = planUser(user, REFERENCE);

    // Assert
    expect(plan.kind === "map" && plan.ogSubscriptionKeys).toEqual(["LOCATION_ID|42", "CASE_NUMBER|T123", "CASE_NAME|Smith v Jones"]);
  });

  it("should migrate the user and their other subscriptions when one subscription fails", () => {
    // Arrange
    const user = buildUser({
      subscriptions: [
        buildSubscription({ searchValue: "1" }),
        buildSubscription({ searchValue: "9999" }),
        buildSubscription({ channel: "API_COURTEL" }),
        buildSubscription({ searchValue: "1" })
      ],
      subscriptionListType: { listType: ["UNKNOWN_LIST"], listLanguage: ["ENGLISH"] }
    });

    // Act
    const plan = planUser(user, REFERENCE);

    // Assert
    expect(plan).toEqual({
      kind: "map",
      sourceId: "7F1D6C1E-0000-4000-8000-000000000001",
      user: expect.objectContaining({ userProvenanceId: "b2c-object-id" }),
      subscriptions: [{ searchType: "LOCATION_ID", searchValue: "1", caseName: null, caseNumber: null }],
      ogSubscriptionKeys: ["LOCATION_ID|1", "LOCATION_ID|9999"],
      subscriptionSkips: { NON_EMAIL_CHANNEL: 1, DUPLICATE_IN_OG_CATH: 1 },
      subscriptionFailures: 1,
      failures: [
        {
          recordType: "SUBSCRIPTION",
          sourceId: "LOCATION_ID:9999",
          parentSourceId: "7F1D6C1E-0000-4000-8000-000000000001",
          reason: "LOCATION_NOT_FOUND"
        },
        { recordType: "LIST_TYPE", sourceId: "UNKNOWN_LIST", parentSourceId: "7F1D6C1E-0000-4000-8000-000000000001", reason: "LIST_TYPE_NOT_FOUND" }
      ],
      listTypeIds: [],
      listLanguage: ["ENGLISH"]
    });
  });

  it("should record a failed user with no email or name in the failure", () => {
    // Act
    const plan = planUser(buildUser({ roles: "INTERNAL_SUPER_ADMIN_LOCAL", subscriptions: [buildSubscription()] }), REFERENCE);

    // Assert
    expect(plan).toEqual({
      kind: "fail",
      sourceId: "7F1D6C1E-0000-4000-8000-000000000001",
      subscriptionCount: 1,
      failure: { recordType: "USER", sourceId: "7F1D6C1E-0000-4000-8000-000000000001", reason: "UNMAPPED_ROLE", detail: "role INTERNAL_SUPER_ADMIN_LOCAL" }
    });
    expect(JSON.stringify(plan)).not.toContain("person@example.com");
  });

  it("should identify a failed user without a user ID by their provenance ID", () => {
    expect(planUser(buildUser({ userId: undefined }), REFERENCE)).toEqual(expect.objectContaining({ kind: "fail", sourceId: "b2c-object-id" }));
  });

  it("should count a skipped user's subscriptions, with the user's skip reason", () => {
    expect(planUser(buildUser({ roles: "GENERAL_THIRD_PARTY", subscriptions: [buildSubscription(), buildSubscription()] }), REFERENCE)).toEqual({
      kind: "skip",
      reason: "THIRD_PARTY",
      sourceId: "7F1D6C1E-0000-4000-8000-000000000001",
      subscriptionCount: 2
    });
  });

  it("should skip a subscription as DUPLICATE_IN_OG_CATH when the user has the same search type and value twice once mapped", () => {
    // Arrange
    const user = buildUser({
      subscriptions: [
        buildSubscription({ searchType: "CASE_NUMBER", searchValue: "T1" }),
        buildSubscription({ searchType: "CASE_NUMBER", searchValue: " T1 " }),
        buildSubscription({ searchType: "CASE_NAME", searchValue: "T1" })
      ]
    });

    // Act
    const plan = planUser(user, REFERENCE);

    // Assert
    expect(plan).toEqual(
      expect.objectContaining({
        subscriptions: [expect.objectContaining({ searchType: "CASE_NUMBER" }), expect.objectContaining({ searchType: "CASE_NAME" })],
        subscriptionSkips: { DUPLICATE_IN_OG_CATH: 1 }
      })
    );
  });

  it("should not record a skip reason for a failed subscription", () => {
    // Act
    const plan = planUser(buildUser({ subscriptions: [buildSubscription({ searchValue: "9999" }), buildSubscription({ searchValue: "9999" })] }), REFERENCE);

    // Assert
    expect(plan).toEqual(expect.objectContaining({ subscriptionSkips: {}, subscriptionFailures: 2 }));
  });
});
