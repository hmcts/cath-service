import { describe, expect, it } from "vitest";
import type { AiUser } from "./ai-cath-source.js";
import { buildOgCathIndex } from "./og-cath-index.js";
import { countPlanned, isMediaCreate, planReverseUser, type ReversePlan, type WritePlan } from "./planning.js";
import type { ReverseReferenceData } from "./reference-data.js";

const REFERENCE: ReverseReferenceData = {
  locationNameById: new Map([
    [1, "Oxford Combined Court Centre"],
    [2, "Birmingham Civil and Family Justice Centre"]
  ]),
  listTypeNameById: new Map([
    [11, "CIVIL_DAILY_CAUSE_LIST"],
    [12, "FAMILY_DAILY_CAUSE_LIST"],
    [13, "CROWN_ADVANCED_PDDA_LIST"],
    [14, "TRAFFIC_ONLY_IN_AI_CATH"]
  ])
};
const AI_USER_ID = "a1000000-0000-4000-8000-000000000001";

function buildAiUser(overrides: Partial<AiUser> = {}): AiUser {
  return {
    userId: AI_USER_ID,
    email: "person@example.com",
    firstName: "Pat",
    surname: "AiSurname",
    userProvenance: "CFT_IDAM",
    userProvenanceId: "cft-1",
    role: "VERIFIED",
    createdDate: new Date("2001-01-02T09:00:00Z"),
    lastSignedInDate: new Date("2001-01-05T09:00:30Z"),
    lastVerifiedDate: new Date("2001-01-02T09:00:00Z"),
    subscriptions: [subscription("LOCATION_ID", "1")],
    subscriptionListTypes: [{ listTypeIds: [11], listLanguage: ["ENGLISH"] }],
    ...overrides
  };
}

function subscription(searchType: string, searchValue: string) {
  return { searchType, searchValue, caseName: null, caseNumber: null, dateAdded: new Date("2001-01-15T09:00:00Z") };
}

function ogUser(overrides: Record<string, unknown> = {}) {
  return {
    userId: "og-1",
    userProvenance: "CFT_IDAM",
    provenanceUserId: "cft-1",
    email: "someone-else@example.com",
    roles: "VERIFIED",
    surname: "OgSurname",
    lastSignedInDate: "2001-01-05T09:00:00Z",
    lastVerifiedDate: "2001-01-02T09:00:00Z",
    subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" }],
    subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] },
    ...overrides
  };
}

function plan(user: AiUser, ogUsers: ReturnType<typeof ogUser>[] = [ogUser()]) {
  return planReverseUser(user, buildOgCathIndex(ogUsers), REFERENCE);
}

function writeOf(result: ReversePlan): WritePlan {
  if (result.kind !== "write") throw new Error(`Expected a write plan, got ${result.kind}`);
  return result;
}

describe("planReverseUser", () => {
  describe("a user missing from OG CaTH", () => {
    it("should create it with its names, then set AI CaTH's sign-in and verified dates and add its subscriptions and list types", () => {
      // Act
      const result = plan(buildAiUser({ subscriptions: [subscription("LOCATION_ID", "1"), subscription("CASE_NUMBER", "T1")] }), []);

      // Assert
      expect(result).toEqual({
        kind: "write",
        sourceId: AI_USER_ID,
        userProvenance: "CFT_IDAM",
        provenanceUserId: "cft-1",
        create: {
          userProvenance: "CFT_IDAM",
          provenanceUserId: "cft-1",
          email: "person@example.com",
          roles: "VERIFIED",
          forenames: "Pat",
          surname: "AiSurname"
        },
        dates: { lastSignedInDate: new Date("2001-01-05T09:00:30Z"), lastVerifiedDate: new Date("2001-01-02T09:00:00Z") },
        subscriptions: [
          { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1", locationName: "Oxford Combined Court Centre" },
          { channel: "EMAIL", searchType: "CASE_NUMBER", searchValue: "T1", caseNumber: "T1" }
        ],
        listTypes: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] },
        addedListTypes: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] },
        removedListLanguages: [],
        subscriptionSkips: {},
        subscriptionFailures: [],
        listTypeFailures: [],
        subscriptionCount: 2
      });
    });

    it("should set no sign-in date for a new user who has never signed in to AI CaTH, leaving PIP's now", () => {
      expect(writeOf(plan(buildAiUser({ lastSignedInDate: null }), [])).dates).toEqual({ lastVerifiedDate: new Date("2001-01-02T09:00:00Z") });
    });

    it("should create a new user with nothing else to add, so OG CaTH gets the account", () => {
      // Act
      const result = writeOf(plan(buildAiUser({ subscriptions: [], subscriptionListTypes: [], lastSignedInDate: null }), []));

      // Assert
      expect(result.create).toMatchObject({ provenanceUserId: "cft-1" });
      expect(result.subscriptions).toEqual([]);
      expect(result).not.toHaveProperty("listTypes");
    });

    it("should create a user whose email another OG CaTH user has, because email is not a matching key", () => {
      expect(writeOf(plan(buildAiUser({ userProvenanceId: "cft-2", email: "someone-else@example.com" }))).create).toMatchObject({
        provenanceUserId: "cft-2"
      });
    });

    it("should create a missing media user, marked as needing the admin requester", () => {
      // Act
      const result = plan(buildAiUser({ userProvenance: "PI_AAD", subscriptions: [subscription("LOCATION_ID", "1"), subscription("CASE_ID", "X")] }), []);

      // Assert
      expect(writeOf(result)).toMatchObject({
        create: { userProvenance: "PI_AAD", roles: "VERIFIED" },
        subscriptions: [{ searchType: "LOCATION_ID", searchValue: "1" }],
        subscriptionFailures: [{ sourceId: "CASE_ID:X", reason: "UNMAPPED_SEARCH_TYPE" }]
      });
      expect(isMediaCreate(result)).toBe(true);
    });

    it("should not mark a CFT IDAM create, or a media user already in OG CaTH, as needing the requester", () => {
      expect(isMediaCreate(plan(buildAiUser(), []))).toBe(false);
      expect(
        isMediaCreate(
          plan(buildAiUser({ userProvenance: "PI_AAD", subscriptions: [subscription("LOCATION_ID", "2")] }), [ogUser({ userProvenance: "PI_AAD" })])
        )
      ).toBe(false);
    });

    it("should fail a new user whose email PIP would refuse, which the dry run predicts", () => {
      // Act
      const result = plan(buildAiUser({ email: `${"a".repeat(250)}@test.net` }), []);

      // Assert
      expect(result).toMatchObject({ kind: "fail", failure: { recordType: "USER", sourceId: AI_USER_ID, reason: "USER_INVALID", detail: "email too long" } });
    });
  });

  describe("a user already in OG CaTH", () => {
    it("should be unchanged, with nothing to write, when nothing is later or missing, names and email ignored", () => {
      // Act
      const result = plan(buildAiUser());

      // Assert
      expect(result.kind).toBe("unchanged");
      expect(countPlanned(result as Exclude<ReversePlan, WritePlan>)).toEqual({
        tallies: { USER: { migrated: 0, skipped: 1, failed: 0 }, SUBSCRIPTION: { migrated: 0, skipped: 1, failed: 0 } },
        skips: { USER: { ALREADY_IN_OG_CATH: 1 }, SUBSCRIPTION: { ALREADY_IN_OG_CATH: 1 } },
        failures: []
      });
    });

    it("should ignore a sign-in date within a minute of OG CaTH's", () => {
      expect(plan(buildAiUser({ lastSignedInDate: new Date("2001-01-05T09:01:00Z") })).kind).toBe("unchanged");
    });

    it("should never create the user again: only the later sign-in date, against the OG CaTH user", () => {
      // Act
      const result = plan(buildAiUser({ lastSignedInDate: new Date("2001-01-05T09:01:01Z") }));

      // Assert
      expect(result).toEqual({
        kind: "write",
        sourceId: AI_USER_ID,
        userProvenance: "CFT_IDAM",
        provenanceUserId: "cft-1",
        ogUserId: "og-1",
        dates: { lastSignedInDate: new Date("2001-01-05T09:01:01Z") },
        subscriptions: [],
        subscriptionSkips: { ALREADY_IN_OG_CATH: 1 },
        subscriptionFailures: [],
        listTypeFailures: [],
        subscriptionCount: 1
      });
    });

    it("should never move OG CaTH's sign-in date back", () => {
      expect(plan(buildAiUser({ lastSignedInDate: new Date("2000-01-01T00:00:00Z") })).kind).toBe("unchanged");
    });

    it("should set the sign-in date when OG CaTH has none", () => {
      expect(writeOf(plan(buildAiUser(), [ogUser({ lastSignedInDate: undefined })])).dates).toEqual({ lastSignedInDate: new Date("2001-01-05T09:00:30Z") });
    });

    it("should send only a later verified date, so a media user re-verified in AI CaTH keeps that in OG CaTH", () => {
      // Act
      const result = plan(buildAiUser({ userProvenance: "PI_AAD", lastVerifiedDate: new Date("2001-03-01T10:00:00Z") }), [
        ogUser({ userProvenance: "PI_AAD" })
      ]);

      // Assert
      expect(writeOf(result).dates).toEqual({ lastVerifiedDate: new Date("2001-03-01T10:00:00Z") });
    });

    it("should never move OG CaTH's verified date back", () => {
      expect(plan(buildAiUser({ lastVerifiedDate: new Date("2000-01-01T00:00:00Z") })).kind).toBe("unchanged");
    });

    it("should add AI CaTH's new list types to OG CaTH's and replace the language with AI CaTH's, because configure replaces the set", () => {
      // Act
      const result = plan(buildAiUser({ subscriptionListTypes: [{ listTypeIds: [12], listLanguage: ["WELSH"] }] }));

      // Assert
      expect(writeOf(result).listTypes).toEqual({ listType: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["WELSH"] });
      expect(writeOf(result).addedListTypes).toEqual({ listType: ["FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["WELSH"] });
      expect(writeOf(result).removedListLanguages).toEqual(["ENGLISH"]);
    });

    it.each([
      { change: "English to Welsh", og: ["ENGLISH"], ai: ["WELSH"], added: ["WELSH"], removed: ["ENGLISH"] },
      { change: "Welsh to English", og: ["WELSH"], ai: ["ENGLISH"], added: ["ENGLISH"], removed: ["WELSH"] },
      { change: "both to Welsh", og: ["ENGLISH", "WELSH"], ai: ["WELSH"], added: [], removed: ["ENGLISH"] },
      { change: "English to both", og: ["ENGLISH"], ai: ["ENGLISH", "WELSH"], added: ["WELSH"], removed: [] }
    ])("should send AI CaTH's language when only the language changed from $change", ({ og, ai, added, removed }) => {
      // Act
      const result = writeOf(
        plan(buildAiUser({ subscriptionListTypes: [{ listTypeIds: [11], listLanguage: ai }] }), [
          ogUser({ subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: og } })
        ])
      );

      // Assert
      expect(result.listTypes).toEqual({ listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ai });
      expect(result.addedListTypes).toEqual({ listType: [], listLanguage: added });
      expect(result.removedListLanguages).toEqual(removed);
    });

    it("should treat the same languages in a different order as unchanged", () => {
      // Act
      const result = plan(buildAiUser({ subscriptionListTypes: [{ listTypeIds: [11], listLanguage: ["ENGLISH", "WELSH"] }] }), [
        ogUser({ subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["WELSH", "ENGLISH"] } })
      ]);

      // Assert
      expect(result.kind).toBe("unchanged");
    });

    it("should keep OG CaTH's language when AI CaTH has no language to send", () => {
      expect(plan(buildAiUser({ subscriptionListTypes: [{ listTypeIds: [11], listLanguage: [] }] })).kind).toBe("unchanged");
    });

    it("should create the set when OG CaTH has no list type row", () => {
      expect(writeOf(plan(buildAiUser(), [ogUser({ subscriptionListType: null })])).listTypes).toEqual({
        listType: ["CIVIL_DAILY_CAUSE_LIST"],
        listLanguage: ["ENGLISH"]
      });
    });

    it("should send no list types when AI CaTH's are a subset of OG CaTH's, so nothing is narrowed", () => {
      expect(plan(buildAiUser({ subscriptionListTypes: [] })).kind).toBe("unchanged");
    });

    it("should send only the subscriptions OG CaTH lacks, so PIP never replaces one, skipping the rest as ALREADY_IN_OG_CATH", () => {
      // Act
      const result = plan(buildAiUser({ subscriptions: [subscription("LOCATION_ID", "1"), subscription("LOCATION_ID", "2")] }));

      // Assert
      expect(writeOf(result).subscriptions).toEqual([
        { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "2", locationName: "Birmingham Civil and Family Justice Centre" }
      ]);
      expect(result).toMatchObject({ subscriptionSkips: { ALREADY_IN_OG_CATH: 1 } });
    });

    it("should never send a matched user's email, names or role, so a bad AI CaTH email does not stop its subscriptions", () => {
      // Act
      const result = writeOf(plan(buildAiUser({ email: " ", subscriptions: [subscription("LOCATION_ID", "2")] })));

      // Assert
      expect(result).not.toHaveProperty("create");
      expect(result.ogUserId).toBe("og-1");
    });

    it("should fail an identity OG CaTH holds twice, writing nothing, because PIP's lookup by identity fails then", () => {
      // Act
      const result = plan(buildAiUser({ subscriptions: [subscription("LOCATION_ID", "2")] }), [ogUser(), ogUser({ userId: "og-2" })]);

      // Assert
      expect(result).toEqual({
        kind: "fail",
        sourceId: AI_USER_ID,
        subscriptionCount: 1,
        failure: { recordType: "USER", sourceId: AI_USER_ID, reason: "OG_ACCOUNT_DUPLICATED", detail: "2 OG CaTH accounts" }
      });
      expect(countPlanned(result as Exclude<ReversePlan, WritePlan>).skips.SUBSCRIPTION).toEqual({ USER_NOT_MIGRATED: 1 });
    });

    it("should fail a match with no OG CaTH user ID, which no write could name", () => {
      expect(plan(buildAiUser(), [ogUser({ userId: undefined })])).toMatchObject({
        kind: "fail",
        failure: { reason: "WRITE_FAILED", detail: "OG CaTH account has no user ID" }
      });
    });

    it("should update an existing media user against its own OG CaTH ID", () => {
      // Act
      const result = plan(buildAiUser({ userProvenance: "PI_AAD", lastSignedInDate: new Date("2001-02-01T00:00:00Z") }), [
        ogUser({ userProvenance: "PI_AAD" })
      ]);

      // Assert
      expect(writeOf(result)).toMatchObject({ userProvenance: "PI_AAD", ogUserId: "og-1", dates: { lastSignedInDate: new Date("2001-02-01T00:00:00Z") } });
    });
  });

  describe("records that cannot map", () => {
    it("should skip an admin and every subscription as ADMIN_ACCOUNT", () => {
      // Act
      const result = plan(buildAiUser({ role: "SYSTEM_ADMIN", userProvenance: "SSO" }));

      // Assert
      expect(countPlanned(result as Exclude<ReversePlan, WritePlan>).skips).toEqual({ USER: { ADMIN_ACCOUNT: 1 }, SUBSCRIPTION: { ADMIN_ACCOUNT: 1 } });
    });

    it("should fail an unmappable subscription and list type on their own, still writing the user", () => {
      // Act
      const result = plan(
        buildAiUser({
          subscriptions: [subscription("CASE_ID", "C1"), subscription("LOCATION_ID", "999"), subscription("CASE_NAME", "R v Smith")],
          subscriptionListTypes: [{ listTypeIds: [11, 14], listLanguage: ["ENGLISH"] }]
        }),
        []
      );

      // Assert
      expect(writeOf(result).subscriptions).toEqual([{ channel: "EMAIL", searchType: "CASE_NAME", searchValue: "R v Smith", caseName: "R v Smith" }]);
      expect(result).toMatchObject({
        subscriptionFailures: [
          { recordType: "SUBSCRIPTION", sourceId: "CASE_ID:C1", parentSourceId: AI_USER_ID, reason: "UNMAPPED_SEARCH_TYPE" },
          { recordType: "SUBSCRIPTION", sourceId: "LOCATION_ID:999", parentSourceId: AI_USER_ID, reason: "LOCATION_NOT_FOUND" }
        ],
        listTypeFailures: [{ recordType: "LIST_TYPE", sourceId: "TRAFFIC_ONLY_IN_AI_CATH", parentSourceId: AI_USER_ID, reason: "LIST_TYPE_NOT_IN_OG_CATH" }]
      });
    });

    it("should count an unchanged user's mapping failures", () => {
      // Act
      const result = plan(buildAiUser({ subscriptions: [subscription("LOCATION_ID", "1"), subscription("CASE_ID", "C1")] }));

      // Assert
      expect(result.kind).toBe("unchanged");
      expect(countPlanned(result as Exclude<ReversePlan, WritePlan>)).toMatchObject({
        tallies: { USER: { migrated: 0, skipped: 1, failed: 0 }, SUBSCRIPTION: { migrated: 0, skipped: 1, failed: 1 } },
        failures: [{ sourceId: "CASE_ID:C1", reason: "UNMAPPED_SEARCH_TYPE" }]
      });
    });
  });
});

describe("planReverseUser characterisation", () => {
  it("should fail an unmapped identity before looking at OG CaTH", () => {
    // Arrange
    const user = buildAiUser({ role: "SOMETHING_ELSE", subscriptions: [subscription("LOCATION_ID", "1"), subscription("LOCATION_ID", "2")] });

    // Act
    const result = plan(user, [ogUser(), ogUser({ userId: "og-2" })]);

    // Assert
    expect(result).toEqual({
      kind: "fail",
      sourceId: AI_USER_ID,
      subscriptionCount: 2,
      failure: { recordType: "USER", sourceId: AI_USER_ID, reason: expect.any(String), detail: "role SOMETHING_ELSE" }
    });
  });

  it("should fail with the missing provenance user ID detail", () => {
    // Arrange
    const user = buildAiUser({ userProvenanceId: "  " });

    // Act
    const result = plan(user);

    // Assert
    expect(result.kind).toBe("fail");
    expect(result.kind === "fail" && result.failure.detail).toBe("missing provenance user ID");
  });
});
