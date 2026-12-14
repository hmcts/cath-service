import { describe, expect, it } from "vitest";
import { countUser } from "../run/batch-tally.js";
import type { AiUser } from "./ai-cath-source.js";
import type { WritePlan } from "./planning.js";
import { reportPlannedUser, reportUserNoLongerInAiCath, reportWrittenUser } from "./run-user-report.js";

const AI_USER_ID = "a1000000-0000-4000-8000-000000000001";

function buildAiUser(overrides: Partial<AiUser> = {}): AiUser {
  return {
    userId: AI_USER_ID,
    email: "person@example.com",
    firstName: "Pat",
    surname: "Person",
    userProvenance: "CFT_IDAM",
    userProvenanceId: "cft-1",
    role: "VERIFIED",
    createdDate: new Date("2001-01-02T09:00:00Z"),
    lastSignedInDate: new Date("2001-01-05T09:00:00Z"),
    lastVerifiedDate: null,
    subscriptions: [
      { searchType: "LOCATION_ID", searchValue: "1", caseName: null, caseNumber: null, dateAdded: new Date("2001-01-15T09:00:00Z") },
      { searchType: "LOCATION_ID", searchValue: "2", caseName: null, caseNumber: null, dateAdded: new Date("2001-01-15T09:00:00Z") }
    ],
    subscriptionListTypes: [],
    ...overrides
  };
}

function updatePlan(overrides: Partial<WritePlan> = {}): WritePlan {
  return {
    kind: "write",
    sourceId: AI_USER_ID,
    userProvenance: "CFT_IDAM",
    provenanceUserId: "cft-1",
    ogUserId: "og-1",
    dates: { lastSignedInDate: new Date("2001-01-05T09:00:00Z") },
    subscriptions: [
      { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1", locationName: "Court One" },
      { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "2", locationName: "Court Two" }
    ],
    listTypes: { listType: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] },
    addedListTypes: { listType: ["FAMILY_DAILY_CAUSE_LIST"], listLanguage: [] },
    subscriptionSkips: {},
    subscriptionFailures: [],
    listTypeFailures: [],
    subscriptionCount: 2,
    ...overrides
  };
}

describe("reverse users run report", () => {
  describe("reportPlannedUser", () => {
    it("should record a skipped user with its reason and its subscriptions as skipped, and no OG CaTH user ID", () => {
      // Act
      const result = reportPlannedUser(buildAiUser({ role: "SYSTEM_ADMIN" }), {
        kind: "skip",
        reason: "ADMIN_ACCOUNT",
        sourceId: AI_USER_ID,
        subscriptionCount: 2
      });

      // Assert
      expect(result).toMatchObject({
        aiUserId: AI_USER_ID,
        ogUserId: null,
        role: "SYSTEM_ADMIN",
        outcome: "SKIPPED",
        reason: "ADMIN_ACCOUNT",
        subscriptionsSkipped: 2
      });
    });

    it("should record an unchanged existing user with its OG CaTH user ID and the subscriptions already there", () => {
      // Act
      const result = reportPlannedUser(buildAiUser(), {
        kind: "unchanged",
        ogUserId: "og-1",
        sourceId: AI_USER_ID,
        subscriptionSkips: { ALREADY_IN_OG_CATH: 2 },
        subscriptionFailures: [],
        listTypeFailures: [],
        subscriptionCount: 2
      });

      // Assert
      expect(result).toMatchObject({ ogUserId: "og-1", outcome: "EXISTING", subscriptionsInAi: 2, subscriptionsSkipped: 0, subscriptionsAdded: 0 });
    });
  });

  describe("reportWrittenUser", () => {
    it("should record the dates sent, subscriptions added and only the list types OG CaTH did not have", () => {
      // Arrange
      const written = { ...countUser({ kind: "migrated" }, { migrated: 2 }), failures: [], ogUserId: "og-1" };

      // Act
      const result = reportWrittenUser(buildAiUser(), updatePlan(), written);

      // Assert
      expect(result).toMatchObject({
        ogUserId: "og-1",
        outcome: "EXISTING",
        differingFields: ["LAST_SIGNED_IN_DATE"],
        subscriptionsAdded: 2,
        listTypesAdded: ["FAMILY_DAILY_CAUSE_LIST"],
        listLanguagesAdded: [],
        listLanguagesRemoved: [],
        subscriptionsRemoved: 0,
        listTypesRemoved: []
      });
    });

    it("should record a language replaced by AI CaTH's choice as added and removed", () => {
      // Arrange
      const written = { ...countUser({ kind: "migrated" }, { migrated: 0 }), failures: [], ogUserId: "og-1" };
      const plan = updatePlan({
        listTypes: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["WELSH"] },
        addedListTypes: { listType: [], listLanguage: ["WELSH"] },
        removedListLanguages: ["ENGLISH"]
      });

      // Act
      const result = reportWrittenUser(buildAiUser(), plan, written);

      // Assert
      expect(result).toMatchObject({ listLanguagesAdded: ["WELSH"], listLanguagesRemoved: ["ENGLISH"], listTypesRemoved: [] });
    });

    it("should keep the OG CaTH user ID and what was written when the account went part-way, and record the user as failed", () => {
      // Arrange
      const written = {
        ...countUser({ kind: "failed" }, { migrated: 1, skips: { USER_NOT_MIGRATED: 1 } }),
        failures: [{ recordType: "USER", sourceId: AI_USER_ID, reason: "WRITE_FAILED", detail: "OG CaTH account not found" }],
        ogUserId: "og-1"
      };

      // Act
      const result = reportWrittenUser(buildAiUser(), updatePlan(), written);

      // Assert
      expect(result).toMatchObject({
        ogUserId: "og-1",
        outcome: "FAILED",
        reason: "WRITE_FAILED",
        subscriptionsAdded: 1,
        subscriptionsSkipped: 1,
        differingFields: [],
        listTypesAdded: []
      });
    });

    it("should record a dry run's create as a new user with no OG CaTH user ID yet", () => {
      // Arrange
      const plan = updatePlan({
        ogUserId: undefined,
        create: { userProvenance: "CFT_IDAM", provenanceUserId: "cft-1", email: "person@example.com", roles: "VERIFIED" }
      });
      const written = { ...countUser({ kind: "migrated" }, { migrated: 2 }), failures: [] };

      // Act
      const result = reportWrittenUser(buildAiUser(), plan, written);

      // Assert
      expect(result).toMatchObject({ ogUserId: null, outcome: "NEW", subscriptionsAdded: 2 });
    });
  });

  describe("reportUserNoLongerInAiCath", () => {
    it("should record the user as skipped, with all of its subscriptions skipped", () => {
      // Act
      const result = reportUserNoLongerInAiCath(buildAiUser());

      // Assert
      expect(result).toMatchObject({ aiUserId: AI_USER_ID, ogUserId: null, outcome: "SKIPPED", reason: "NO_LONGER_IN_AI_CATH", subscriptionsSkipped: 2 });
    });
  });
});
