import { describe, expect, it } from "vitest";
import type { AiUser } from "./ai-cath-source.js";
import { mapAiUserIdentity, subscriptionKey, toPipListTypes, toPipSubscription, toPiUserCreate } from "./mapping.js";
import type { ReverseReferenceData } from "./reference-data.js";

const REFERENCE: ReverseReferenceData = {
  locationNameById: new Map([[1, "Oxford Combined Court Centre"]]),
  listTypeNameById: new Map([
    [11, "CIVIL_DAILY_CAUSE_LIST"],
    [13, "CROWN_ADVANCED_PDDA_LIST"],
    [14, "CIC_DAILY_HEARING_LIST"],
    [15, "INTERIM_APPLICATIONS_DAILY_CAUSE_LIST"],
    [16, "TRAFFIC_ONLY_IN_AI_CATH"]
  ])
};

function buildAiUser(overrides: Partial<AiUser> = {}): AiUser {
  return {
    userId: "a1000000-0000-4000-8000-000000000001",
    email: "person@example.com",
    firstName: "Pat",
    surname: "Person",
    userProvenance: "CFT_IDAM",
    userProvenanceId: "cft-1",
    role: "VERIFIED",
    createdDate: new Date("2001-01-02T09:00:00Z"),
    lastSignedInDate: new Date("2001-01-20T09:00:00Z"),
    subscriptions: [],
    subscriptionListTypes: [],
    ...overrides
  };
}

function subscription(searchType: string, searchValue: string, overrides = {}) {
  return { searchType, searchValue, caseName: null, caseNumber: null, dateAdded: new Date("2001-01-15T09:00:00Z"), ...overrides };
}

describe("mapAiUserIdentity", () => {
  it.each([
    { role: "SYSTEM_ADMIN", userProvenance: "SSO" },
    { role: "INTERNAL_ADMIN_CTSC", userProvenance: "SSO" },
    { role: "INTERNAL_ADMIN_LOCAL", userProvenance: "SSO" },
    { role: "INTERNAL_ADMIN_LOCAL", userProvenance: "PI_AAD" }
  ])("should skip the admin $role ($userProvenance) as ADMIN_ACCOUNT", (user) => {
    expect(mapAiUserIdentity(buildAiUser(user))).toEqual({ kind: "skip", reason: "ADMIN_ACCOUNT" });
  });

  it("should fail any other role that is not VERIFIED as USER_INVALID", () => {
    expect(mapAiUserIdentity(buildAiUser({ role: "GENERAL_THIRD_PARTY" }))).toEqual({
      kind: "fail",
      reason: "USER_INVALID",
      detail: "role GENERAL_THIRD_PARTY"
    });
  });

  it.each(["PI_AAD", "CFT_IDAM", "CRIME_IDAM"])("should map the %s provenance as the same value", (userProvenance) => {
    expect(mapAiUserIdentity(buildAiUser({ userProvenance }))).toEqual({ kind: "map", userProvenance, provenanceUserId: "cft-1" });
  });

  it.each(["SSO", "B2C_UNKNOWN"])("should fail a VERIFIED user with the %s provenance as UNMAPPED_PROVENANCE", (userProvenance) => {
    expect(mapAiUserIdentity(buildAiUser({ userProvenance }))).toEqual({ kind: "fail", reason: "UNMAPPED_PROVENANCE", detail: `provenance ${userProvenance}` });
  });

  it("should fail a blank provenance user ID as USER_INVALID", () => {
    expect(mapAiUserIdentity(buildAiUser({ userProvenanceId: "  " }))).toEqual({ kind: "fail", reason: "USER_INVALID", detail: "missing provenance user ID" });
  });
});

describe("toPiUserCreate", () => {
  const identity = { userProvenance: "CFT_IDAM", provenanceUserId: "cft-1" };

  it("should build the add/pi body with the names, and no user ID or dates, which PIP generates and overwrites", () => {
    expect(toPiUserCreate(buildAiUser(), identity)).toEqual({
      kind: "map",
      user: { userProvenance: "CFT_IDAM", provenanceUserId: "cft-1", email: "person@example.com", roles: "VERIFIED", forenames: "Pat", surname: "Person" }
    });
  });

  it("should leave out blank names", () => {
    expect(toPiUserCreate(buildAiUser({ firstName: null, surname: " " }), identity)).toEqual({
      kind: "map",
      user: { userProvenance: "CFT_IDAM", provenanceUserId: "cft-1", email: "person@example.com", roles: "VERIFIED" }
    });
  });

  it.each([
    { name: "missing", email: " ", detail: "missing email" },
    { name: "over PIP's 254 characters", email: `${"a".repeat(246)}@test.net`, detail: "email too long" }
  ])("should fail an email that is $name as USER_INVALID", ({ email, detail }) => {
    expect(toPiUserCreate(buildAiUser({ email }), identity)).toEqual({ kind: "fail", reason: "USER_INVALID", detail });
  });

  it("should accept an email of exactly 254 characters", () => {
    expect(toPiUserCreate(buildAiUser({ email: `${"a".repeat(245)}@test.net` }), identity).kind).toBe("map");
  });
});

describe("toPipSubscription", () => {
  it.each([
    {
      name: "a known location, with its AI CaTH name",
      input: subscription("LOCATION_ID", "1"),
      expected: { kind: "map", subscription: { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1", locationName: "Oxford Combined Court Centre" } }
    },
    {
      name: "a case number",
      input: subscription("CASE_NUMBER", "T123", { caseName: "R v Smith" }),
      expected: { kind: "map", subscription: { channel: "EMAIL", searchType: "CASE_NUMBER", searchValue: "T123", caseNumber: "T123", caseName: "R v Smith" } }
    },
    {
      name: "a case name",
      input: subscription("CASE_NAME", "R v Smith"),
      expected: { kind: "map", subscription: { channel: "EMAIL", searchType: "CASE_NAME", searchValue: "R v Smith", caseName: "R v Smith" } }
    },
    {
      name: "an unknown location",
      input: subscription("LOCATION_ID", "999"),
      expected: { kind: "fail", reason: "LOCATION_NOT_FOUND", sourceId: "LOCATION_ID:999" }
    },
    {
      name: "a location that is not a number",
      input: subscription("LOCATION_ID", "abc"),
      expected: { kind: "fail", reason: "LOCATION_NOT_FOUND", sourceId: "LOCATION_ID:abc" }
    },
    { name: "a legacy CASE_ID", input: subscription("CASE_ID", "C1"), expected: { kind: "fail", reason: "UNMAPPED_SEARCH_TYPE", sourceId: "CASE_ID:C1" } },
    { name: "a LIST_TYPE", input: subscription("LIST_TYPE", "X"), expected: { kind: "fail", reason: "UNMAPPED_SEARCH_TYPE", sourceId: "LIST_TYPE:X" } }
  ])("should map $name", ({ input, expected }) => {
    expect(toPipSubscription(input, REFERENCE)).toEqual(expected);
  });
});

describe("toPipListTypes", () => {
  it("should send list types by name, keeping only those OG CaTH has, with no renaming", () => {
    // Act
    const result = toPipListTypes({ listTypeIds: [11, 13, 15, 14, 16, 99], listLanguage: ["ENGLISH", "WELSH", "KLINGON"] }, REFERENCE);

    // Assert
    expect(result).toEqual({
      listType: ["CIVIL_DAILY_CAUSE_LIST"],
      listLanguage: ["ENGLISH", "WELSH"],
      failures: [
        { value: "CROWN_ADVANCED_PDDA_LIST", reason: "LIST_TYPE_NOT_IN_OG_CATH" },
        { value: "INTERIM_APPLICATIONS_DAILY_CAUSE_LIST", reason: "LIST_TYPE_NOT_IN_OG_CATH" },
        { value: "CIC_DAILY_HEARING_LIST", reason: "LIST_TYPE_NOT_IN_OG_CATH" },
        { value: "TRAFFIC_ONLY_IN_AI_CATH", reason: "LIST_TYPE_NOT_IN_OG_CATH" },
        { value: "99", reason: "LIST_TYPE_NOT_FOUND" },
        { value: "KLINGON", reason: "UNMAPPED_LANGUAGE" }
      ]
    });
  });

  it("should map no preferences to nothing", () => {
    expect(toPipListTypes(undefined, REFERENCE)).toEqual({ listType: [], listLanguage: [], failures: [] });
  });
});

describe("subscriptionKey", () => {
  it("should key on search type and value only", () => {
    expect(subscriptionKey({ searchType: "LOCATION_ID", searchValue: "1" })).toBe("LOCATION_ID|1");
  });
});
