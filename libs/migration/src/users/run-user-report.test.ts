import { describe, expect, it } from "vitest";
import type { UserPlan } from "./mapping.js";
import { isExistingUserChanged, reportFailedWrite, reportMappedUser, reportUnmappedUser } from "./run-user-report.js";
import type { SourceUser } from "./source.js";

const SOURCE: SourceUser = {
  userId: "7f1d6c1e-0000-4000-8000-000000000001",
  userProvenance: "PI_AAD",
  provenanceUserId: "b2c-1",
  email: "one@example.com",
  roles: "VERIFIED"
};

const NO_LIST_TYPES = { listTypeIds: [], listLanguage: [] };
const PLANNED_LIST_TYPES = { listTypeIds: [12, 11], listLanguage: ["WELSH", "ENGLISH"] };

const LIST_TYPE_NAME_BY_ID = new Map([
  [11, "CIVIL_DAILY_CAUSE_LIST"],
  [12, "FAMILY_DAILY_CAUSE_LIST"]
]);

function buildMappedPlan(overrides: Partial<Extract<UserPlan, { kind: "map" }>> = {}): Extract<UserPlan, { kind: "map" }> {
  return {
    kind: "map",
    sourceId: SOURCE.userId as string,
    user: {
      userId: SOURCE.userId as string,
      email: "one@example.com",
      firstName: "Ellis",
      surname: "Example",
      userProvenance: "PI_AAD",
      userProvenanceId: "b2c-1",
      role: "VERIFIED",
      lastSignedInDate: null
    },
    subscriptions: [
      { searchType: "LOCATION_ID", searchValue: "9001", caseName: null, caseNumber: null },
      { searchType: "CASE_NUMBER", searchValue: "T1", caseName: null, caseNumber: "T1" }
    ],
    ogSubscriptionKeys: ["LOCATION_ID|9001", "CASE_NUMBER|T1"],
    subscriptionSkips: { NON_EMAIL_CHANNEL: 1 },
    subscriptionFailures: 2,
    failures: [
      { recordType: "SUBSCRIPTION", sourceId: "LOCATION_ID:1", parentSourceId: SOURCE.userId, reason: "LOCATION_NOT_FOUND" },
      { recordType: "SUBSCRIPTION", sourceId: "LIST_TYPE:X", parentSourceId: SOURCE.userId, reason: "UNMAPPED_SEARCH_TYPE" },
      { recordType: "LIST_TYPE", sourceId: "OLD_LIST", parentSourceId: SOURCE.userId, reason: "LIST_TYPE_NOT_FOUND" }
    ],
    listTypeIds: [12, 11],
    listLanguage: ["WELSH", "ENGLISH"],
    ...overrides
  };
}

describe("run-user-report", () => {
  describe("reportUnmappedUser", () => {
    it("should report a skipped user with its reason and every subscription skipped", () => {
      // Act
      const report = reportUnmappedUser(
        { ...SOURCE, roles: "GENERAL_THIRD_PARTY" },
        {
          kind: "skip",
          reason: "THIRD_PARTY",
          sourceId: "pip-1",
          subscriptionCount: 3
        }
      );

      // Assert
      expect(report).toEqual(
        expect.objectContaining({
          ogUserId: "pip-1",
          aiUserId: null,
          userProvenance: "PI_AAD",
          role: "GENERAL_THIRD_PARTY",
          outcome: "SKIPPED",
          reason: "THIRD_PARTY",
          subscriptionsSkipped: 3,
          subscriptionsAdded: 0
        })
      );
    });

    it("should report a failed user with the failure's reason", () => {
      // Act
      const report = reportUnmappedUser(SOURCE, {
        kind: "fail",
        sourceId: "pip-1",
        subscriptionCount: 2,
        failure: { recordType: "USER", sourceId: "pip-1", reason: "UNMAPPED_ROLE" }
      });

      // Assert
      expect(report).toEqual(expect.objectContaining({ outcome: "FAILED", reason: "UNMAPPED_ROLE", subscriptionsSkipped: 2 }));
    });

    it("should leave out a missing provenance and role, and cut long codes to the column length", () => {
      // Act
      const report = reportUnmappedUser(
        { ...SOURCE, userProvenance: undefined, roles: "R".repeat(80) },
        {
          kind: "skip",
          reason: "THIRD_PARTY",
          sourceId: "pip-1",
          subscriptionCount: 0
        }
      );

      // Assert
      expect(report.userProvenance).toBeNull();
      expect(report.role).toHaveLength(50);
    });
  });

  describe("reportFailedWrite", () => {
    it("should report the user as failed with every subscription skipped, mapped or not", () => {
      // Act
      const report = reportFailedWrite(SOURCE, buildMappedPlan(), "WRITE_FAILED");

      // Assert
      expect(report).toEqual(expect.objectContaining({ outcome: "FAILED", reason: "WRITE_FAILED", subscriptionsSkipped: 5, aiUserId: null }));
    });
  });

  describe("reportMappedUser", () => {
    it("should report a new user with every subscription, list type and language added, in name order", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan(), {
        aiUserId: "ai-1",
        isUserCreated: true,
        subscriptionsAdded: 2,
        subscriptionsRemoved: 0,
        listTypesWritten: PLANNED_LIST_TYPES,
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report).toEqual({
        ogUserId: SOURCE.userId,
        aiUserId: "ai-1",
        userProvenance: "PI_AAD",
        role: "VERIFIED",
        outcome: "NEW",
        reason: null,
        differingFields: [],
        subscriptionsAdded: 2,
        subscriptionsInAi: 0,
        subscriptionsSkipped: 1,
        subscriptionsFailed: 2,
        subscriptionsRemoved: 0,
        listTypesAdded: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"],
        listLanguagesAdded: ["ENGLISH", "WELSH"],
        listTypesRemoved: [],
        listLanguagesRemoved: [],
        listTypesFailed: 1
      });
    });

    it("should report an existing user with only what is missing from AI CaTH as added", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan(), {
        aiUserId: "ai-1",
        isUserCreated: false,
        subscriptionsAdded: 1,
        subscriptionsRemoved: 0,
        details: { email: "one@example.com", firstName: "Ellis", surname: "Example", role: "VERIFIED" },
        preferences: { listTypeIds: [11], listLanguage: ["ENGLISH"] },
        listTypesWritten: PLANNED_LIST_TYPES,
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report).toEqual(
        expect.objectContaining({
          outcome: "EXISTING",
          differingFields: [],
          subscriptionsAdded: 1,
          subscriptionsInAi: 1,
          listTypesAdded: ["FAMILY_DAILY_CAUSE_LIST"],
          listLanguagesAdded: ["WELSH"]
        })
      );
    });

    it("should report what is removed from an existing user to match OG CaTH", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan({ listTypeIds: [11], listLanguage: ["ENGLISH"] }), {
        aiUserId: "ai-1",
        isUserCreated: false,
        subscriptionsAdded: 0,
        subscriptionsRemoved: 3,
        preferences: { listTypeIds: [11, 12], listLanguage: ["ENGLISH", "WELSH"] },
        listTypesWritten: { listTypeIds: [11], listLanguage: ["ENGLISH"] },
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report).toEqual(
        expect.objectContaining({
          subscriptionsRemoved: 3,
          listTypesAdded: [],
          listTypesRemoved: ["FAMILY_DAILY_CAUSE_LIST"],
          listLanguagesAdded: [],
          listLanguagesRemoved: ["WELSH"]
        })
      );
    });

    it("should name each detail that differs from the existing AI CaTH user, never its value", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan(), {
        aiUserId: "ai-1",
        isUserCreated: false,
        subscriptionsAdded: 0,
        subscriptionsRemoved: 0,
        details: { email: "changed@example.com", firstName: "Other", surname: "Name", role: "SYSTEM_ADMIN" },
        listTypesWritten: PLANNED_LIST_TYPES,
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report.differingFields).toEqual(["EMAIL", "FIRST_NAME", "SURNAME", "ROLE"]);
      expect(JSON.stringify(report)).not.toContain("changed@example.com");
      expect(JSON.stringify(report)).not.toContain("one@example.com");
    });

    it("should treat an email differing only in case or spaces, and a missing name against an empty one, as the same", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan({ user: { ...buildMappedPlan().user, firstName: null } }), {
        aiUserId: "ai-1",
        isUserCreated: false,
        subscriptionsAdded: 0,
        subscriptionsRemoved: 0,
        details: { email: " ONE@example.com ", firstName: "", surname: "Example", role: "VERIFIED" },
        listTypesWritten: PLANNED_LIST_TYPES,
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report.differingFields).toEqual([]);
    });

    it("should show a list type ID with no name by its ID", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan({ listTypeIds: [99] }), {
        aiUserId: "ai-1",
        isUserCreated: true,
        subscriptionsAdded: 0,
        subscriptionsRemoved: 0,
        listTypesWritten: { listTypeIds: [99], listLanguage: [] },
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report.listTypesAdded).toEqual(["99"]);
    });

    it("should report no list types added for a new user with only case subscriptions, whose list types were not written", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan(), {
        aiUserId: "ai-1",
        isUserCreated: true,
        subscriptionsAdded: 1,
        subscriptionsRemoved: 0,
        listTypesWritten: NO_LIST_TYPES,
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report).toEqual(expect.objectContaining({ listTypesAdded: [], listLanguagesAdded: [], listTypesRemoved: [], listLanguagesRemoved: [] }));
    });

    it("should report an existing case-only user as unchanged on a re-run, though OG CaTH has list type preferences", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan(), {
        aiUserId: "ai-1",
        isUserCreated: false,
        subscriptionsAdded: 0,
        subscriptionsRemoved: 0,
        details: { email: "one@example.com", firstName: "Ellis", surname: "Example", role: "VERIFIED" },
        listTypesWritten: NO_LIST_TYPES,
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report.listTypesAdded).toEqual([]);
      expect(report.listLanguagesAdded).toEqual([]);
      expect(isExistingUserChanged(report)).toBe(false);
    });

    it("should report every list type and language removed when the write deleted an existing user's list type row", () => {
      // Act
      const report = reportMappedUser(SOURCE, buildMappedPlan(), {
        aiUserId: "ai-1",
        isUserCreated: false,
        subscriptionsAdded: 0,
        subscriptionsRemoved: 1,
        preferences: { listTypeIds: [11, 12], listLanguage: ["ENGLISH", "WELSH"] },
        listTypesWritten: NO_LIST_TYPES,
        listTypeNameById: LIST_TYPE_NAME_BY_ID
      });

      // Assert
      expect(report).toEqual(
        expect.objectContaining({
          listTypesAdded: [],
          listLanguagesAdded: [],
          listTypesRemoved: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"],
          listLanguagesRemoved: ["ENGLISH", "WELSH"]
        })
      );
      expect(isExistingUserChanged(report)).toBe(true);
    });
  });
});
