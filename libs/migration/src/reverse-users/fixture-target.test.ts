import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { addFixtureOgCathAdmin, createFixtureOgCathTarget, type FixtureUser, inspectFixtureOgCathTarget, resetFixtureOgCathTarget } from "./fixture-target.js";

const NOW = new Date("2026-12-03T10:15:30.456Z");
const CHANGED_ID = "e2e10000-0000-4000-8000-000000000002";
const NEW_CFT_USER = { userProvenance: "CFT_IDAM", provenanceUserId: "cft-new", email: "new@example.com", roles: "VERIFIED", forenames: "Nia", surname: "New" };
const NEW_MEDIA_USER = { ...NEW_CFT_USER, userProvenance: "PI_AAD", provenanceUserId: "b2c-new" };

function ogUser(provenanceUserId: string): FixtureUser | undefined {
  return inspectFixtureOgCathTarget().find((user) => user.provenanceUserId === provenanceUserId);
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((error: unknown) => error);
}

function expectUnavailable(error: unknown, reason: string) {
  expect(error).toBeInstanceOf(PipUnavailableError);
  expect((error as PipUnavailableError).reason).toBe(reason);
}

describe("fixture OG CaTH target", () => {
  const target = createFixtureOgCathTarget();

  beforeEach(() => {
    resetFixtureOgCathTarget();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("readAll", () => {
    it("should read the seed in the shape of GET /migration-support/account, with no created dates or subscription IDs", async () => {
      // Act
      const users = await target.readAll();

      // Assert
      const changed = users.find((user) => user.userId === CHANGED_ID);
      expect(changed).not.toHaveProperty("createdDate");
      expect(changed?.subscriptions).toEqual([
        { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "9001", locationName: "Test Court Alpha", userId: CHANGED_ID }
      ]);
      expect(changed?.subscriptionListType).toEqual({ userId: CHANGED_ID, listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });
      expect(users.filter((user) => user.provenanceUserId === "E2E_REVERSE_duplicate")).toHaveLength(2);
      expect(users.find((user) => user.provenanceUserId === "E2E_REVERSE_og-only")?.subscriptionListType).toBeNull();
    });
  });

  describe("createUser (POST /account/add/pi)", () => {
    it("should create a user with a generated ID and every date set to now", async () => {
      // Act
      const result = await target.createUser(NEW_CFT_USER, undefined);

      // Assert
      expect(result.kind).toBe("created");
      const created = ogUser("cft-new");
      expect(result).toEqual({ kind: "created", userId: created?.userId });
      expect(created).toMatchObject({
        ...NEW_CFT_USER,
        createdDate: "2026-12-03T10:15:30Z",
        lastVerifiedDate: "2026-12-03T10:15:30Z",
        lastSignedInDate: "2026-12-03T10:15:30Z",
        subscriptions: []
      });
      expect(created?.userId).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("should reject an identity OG CaTH already has, with the validator's fixed message", async () => {
      // Act
      const result = await target.createUser({ ...NEW_CFT_USER, provenanceUserId: "E2E_REVERSE_changed" }, undefined);

      // Assert
      expect(result).toEqual({ kind: "rejected", errorMessages: ["Invalid Provenance User Id provided, already exists."] });
      expect(inspectFixtureOgCathTarget().filter((user) => user.provenanceUserId === "E2E_REVERSE_changed")).toHaveLength(1);
    });

    it.each([
      { name: "missing", email: "" },
      { name: "over 254 characters", email: `${"a".repeat(246)}@test.net` },
      { name: "badly formed", email: "e2e-reverse-bad-email@test" }
    ])("should reject an email that is $name", async ({ email }) => {
      expect(await target.createUser({ ...NEW_CFT_USER, email }, undefined)).toEqual({
        kind: "rejected",
        errorMessages: ["Invalid email provided. Should not be null, empty or badly formed."]
      });
    });

    it("should reject a VERIFIED SSO user and a blank provenance ID, collecting every message", async () => {
      // Act
      const result = await target.createUser({ ...NEW_CFT_USER, userProvenance: "SSO", provenanceUserId: " " }, undefined);

      // Assert
      expect(result).toEqual({
        kind: "rejected",
        errorMessages: ["provenance user id must not be blank", "Invalid provenance and role combination provided"]
      });
    });

    it("should reject a SYSTEM_ADMIN, which has its own endpoint", async () => {
      expect(await target.createUser({ ...NEW_CFT_USER, userProvenance: "SSO", roles: "SYSTEM_ADMIN" }, undefined)).toEqual({
        kind: "rejected",
        errorMessages: ["System admins must be created via the /account/add/system-admin endpoint"]
      });
    });

    it.each([
      { name: "provenance", user: { ...NEW_CFT_USER, userProvenance: "B2C_UNKNOWN" } },
      { name: "role", user: { ...NEW_CFT_USER, roles: "SUPERUSER" } }
    ])("should answer an unknown $name with a 400", async ({ user }) => {
      expectUnavailable(await caught(target.createUser(user, undefined)), "unexpected-response");
    });

    it.each(["SYSTEM_ADMIN", "INTERNAL_ADMIN_CTSC", "INTERNAL_SUPER_ADMIN_CTSC"])(
      "should create a PI_AAD verified user when the requester is an OG CaTH %s (#653)",
      async (roles) => {
        // Arrange
        const requesterId = addFixtureOgCathAdmin({ provenanceUserId: "entra-admin", email: "admin@example.com", roles });

        // Act & Assert
        expect((await target.createUser(NEW_MEDIA_USER, requesterId)).kind).toBe("created");
      }
    );

    it.each(["INTERNAL_ADMIN_LOCAL", "INTERNAL_SUPER_ADMIN_LOCAL"])("should refuse a PI_AAD create requested by an OG CaTH %s with a 403", async (roles) => {
      // Arrange
      const requesterId = addFixtureOgCathAdmin({ provenanceUserId: "entra-admin", email: "admin@example.com", roles });

      // Act & Assert
      expectUnavailable(await caught(target.createUser(NEW_MEDIA_USER, requesterId)), "not-authorised");
      expect(ogUser("b2c-new")).toBeUndefined();
    });

    it("should refuse a PI_AAD create requested by a verified user with a 403", async () => {
      expectUnavailable(await caught(target.createUser(NEW_MEDIA_USER, CHANGED_ID)), "not-authorised");
    });

    it("should answer a PI_AAD create with an unknown requester as requester-not-found", async () => {
      expect(await target.createUser(NEW_MEDIA_USER, "00000000-0000-4000-8000-000000000000")).toEqual({ kind: "requester-not-found" });
    });

    it("should answer a PI_AAD create with no requester header as PIP's 404 does through the http target", async () => {
      expectUnavailable(await caught(target.createUser(NEW_MEDIA_USER, undefined)), "unexpected-response");
    });
  });

  describe("updateAccount (PUT /account/provenance)", () => {
    it("should set each date as sent, earlier or later, in whole seconds", async () => {
      // Act
      const later = await target.updateDates("CFT_IDAM", "E2E_REVERSE_changed", {
        lastSignedInDate: new Date("2001-01-20T09:00:00.789Z"),
        lastVerifiedDate: new Date("2001-01-19T08:00:00.456Z")
      });
      const laterUser = ogUser("E2E_REVERSE_changed");
      await target.updateDates("CFT_IDAM", "E2E_REVERSE_changed", { lastSignedInDate: new Date("1999-01-01T00:00:00Z") });

      // Assert
      expect(later).toEqual({ kind: "written" });
      expect(laterUser).toMatchObject({ lastSignedInDate: "2001-01-20T09:00:00Z", lastVerifiedDate: "2001-01-19T08:00:00Z" });
      expect(ogUser("E2E_REVERSE_changed")).toMatchObject({ lastSignedInDate: "1999-01-01T00:00:00Z", lastVerifiedDate: "2001-01-19T08:00:00Z" });
    });

    it("should accept lastVerifiedDate, the other date key", async () => {
      // Act
      await target.updateAccount("CFT_IDAM", "E2E_REVERSE_changed", { lastVerifiedDate: "2002-02-02T02:02:02Z" });

      // Assert
      expect(ogUser("E2E_REVERSE_changed")?.lastVerifiedDate).toBe("2002-02-02T02:02:02Z");
    });

    it.each<{ name: string; params: Record<string, string> }>([
      { name: "another key", params: { surname: "Changed" } },
      { name: "a value Instant.parse refuses", params: { lastSignedInDate: "2001-01-20 09:00" } }
    ])("should answer $name with a 400, changing nothing", async ({ params }) => {
      // Act
      const error = await caught(target.updateAccount("CFT_IDAM", "E2E_REVERSE_changed", params));

      // Assert
      expectUnavailable(error, "unexpected-response");
      expect(ogUser("E2E_REVERSE_changed")).toMatchObject({ surname: "OgSurname", lastSignedInDate: "2001-01-05T09:00:00Z" });
    });

    it("should answer an unknown identity as not found", async () => {
      expect(await target.updateDates("CRIME_IDAM", "E2E_REVERSE_changed", { lastSignedInDate: NOW })).toEqual({ kind: "not-found" });
    });

    it("should fail an identity OG CaTH holds twice, as PIP's Optional lookup does", async () => {
      expectUnavailable(await caught(target.updateDates("CFT_IDAM", "E2E_REVERSE_duplicate", { lastSignedInDate: NOW })), "unreachable");
    });
  });

  describe("postSubscription (POST /subscription)", () => {
    const location2 = { channel: "EMAIL" as const, searchType: "LOCATION_ID", searchValue: "9002", userId: CHANGED_ID, locationName: "Birmingham" };

    it("should add a subscription for a verified requester", async () => {
      // Act
      const result = await target.createSubscription(location2);

      // Assert
      expect(result).toEqual({ kind: "written" });
      expect(ogUser("E2E_REVERSE_changed")?.subscriptions.map((sub) => sub.searchValue)).toEqual(["9001", "9002"]);
    });

    it("should replace a subscription with the same search type and value with a new ID, never copying it", async () => {
      // Arrange
      const before = ogUser("E2E_REVERSE_changed")?.subscriptions[0];

      // Act
      await target.createSubscription({ ...location2, searchValue: "9001", locationName: "Renamed" });

      // Assert
      const after = ogUser("E2E_REVERSE_changed")?.subscriptions ?? [];
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({ searchValue: "9001", locationName: "Renamed" });
      expect(after[0].id).not.toBe(before?.id);
    });

    it("should refuse a requester who is not verified with a 403", async () => {
      // Arrange
      const adminId = addFixtureOgCathAdmin({ provenanceUserId: "entra-admin", email: "admin@example.com" });

      // Act & Assert
      expectUnavailable(await caught(target.postSubscription(location2, adminId)), "not-authorised");
    });

    it("should answer an unknown requester or subscription user as not found", async () => {
      // Arrange
      const unknown = "00000000-0000-4000-8000-000000000000";

      // Act & Assert
      expect(await target.postSubscription(location2, unknown)).toEqual({ kind: "not-found" });
      expect(await target.postSubscription({ ...location2, userId: unknown }, CHANGED_ID)).toEqual({ kind: "not-found" });
    });

    it("should answer a search type that is not a PIP SearchType with a 400", async () => {
      expectUnavailable(await caught(target.createSubscription({ ...location2, searchType: "CASE_ID" })), "unexpected-response");
    });
  });

  describe("putListTypes (PUT /subscription/configure-list-types)", () => {
    it("should replace the user's whole set", async () => {
      // Act
      const result = await target.configureListTypes(CHANGED_ID, { listType: ["FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["WELSH"] });

      // Assert
      expect(result).toEqual({ kind: "written" });
      expect(ogUser("E2E_REVERSE_changed")?.subscriptionListType).toEqual({ listType: ["FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["WELSH"] });
    });

    it("should create the row when the user has none", async () => {
      // Arrange
      const ogOnly = ogUser("E2E_REVERSE_og-only");

      // Act
      await target.configureListTypes(ogOnly?.userId as string, { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });

      // Assert
      expect(ogUser("E2E_REVERSE_og-only")?.subscriptionListType).toEqual({ listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });
    });

    it("should refuse a requester other than the path user with a 403", async () => {
      // Arrange
      const ogOnly = ogUser("E2E_REVERSE_og-only")?.userId as string;

      // Act & Assert
      expectUnavailable(await caught(target.putListTypes(CHANGED_ID, { userId: CHANGED_ID, listType: [], listLanguage: [] }, ogOnly)), "not-authorised");
    });

    it("should refuse a requester who is not verified with a 403", async () => {
      // Arrange
      const adminId = addFixtureOgCathAdmin({ provenanceUserId: "entra-admin", email: "admin@example.com" });

      // Act & Assert
      expectUnavailable(await caught(target.putListTypes(adminId, { userId: adminId, listType: [], listLanguage: [] }, adminId)), "not-authorised");
    });

    it("should answer an unknown user as not found", async () => {
      expect(await target.configureListTypes("00000000-0000-4000-8000-000000000000", { listType: [], listLanguage: [] })).toEqual({ kind: "not-found" });
    });
  });

  describe("state", () => {
    it("should add the running admin once per identity, as an SSO SYSTEM_ADMIN, and lose it on reset", () => {
      // Act
      const first = addFixtureOgCathAdmin({ provenanceUserId: "entra-admin", email: "admin@example.com" });
      const second = addFixtureOgCathAdmin({ provenanceUserId: "entra-admin", email: "admin@example.com" });

      // Assert
      expect(second).toBe(first);
      expect(inspectFixtureOgCathTarget().filter((user) => user.provenanceUserId === "entra-admin")).toEqual([
        expect.objectContaining({ userId: first, userProvenance: "SSO", roles: "SYSTEM_ADMIN", email: "admin@example.com" })
      ]);
      resetFixtureOgCathTarget();
      expect(ogUser("entra-admin")).toBeUndefined();
    });

    it("should hand out copies, so a caller cannot change the state", () => {
      // Act
      const copy = inspectFixtureOgCathTarget();
      copy[0].surname = "Changed";

      // Assert
      expect(inspectFixtureOgCathTarget()[0].surname).toBe("Unchanged");
    });
  });
});
