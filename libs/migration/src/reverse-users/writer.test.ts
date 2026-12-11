import { describe, expect, it, vi } from "vitest";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { RunStoppedError } from "../run/run-stopped-error.js";
import type { OgCathTarget } from "./og-cath-target.js";
import type { WritePlan } from "./planning.js";
import type { MediaCreateRequester } from "./requester.js";
import { createPacer, MIN_REQUEST_INTERVAL_MS, writeUser } from "./writer.js";

const AI_USER_ID = "a1000000-0000-4000-8000-000000000001";
const NEW_OG_ID = "0b4f6c3e-5d2a-4a8b-9c1d-2e3f4a5b6c7d";
const ADMIN = { kind: "og-admin", ogUserId: "og-admin" } as const;
const DATES = { lastSignedInDate: new Date("2001-01-20T09:00:00Z"), lastVerifiedDate: new Date("2001-01-02T09:00:00Z") };
const SUBSCRIPTIONS = [
  { channel: "EMAIL" as const, searchType: "LOCATION_ID", searchValue: "1", locationName: "Oxford Combined Court Centre" },
  { channel: "EMAIL" as const, searchType: "CASE_NUMBER", searchValue: "T1", caseNumber: "T1" }
];
const LIST_TYPES = { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] };
const MAPPING_FAILURES = [
  { recordType: "SUBSCRIPTION", sourceId: "CASE_ID:C1", parentSourceId: AI_USER_ID, reason: "UNMAPPED_SEARCH_TYPE" },
  { recordType: "LIST_TYPE", sourceId: "TRAFFIC_ONLY_IN_AI_CATH", parentSourceId: AI_USER_ID, reason: "LIST_TYPE_NOT_IN_OG_CATH" }
];

function createPlan(overrides: Partial<WritePlan> = {}): WritePlan {
  return {
    kind: "write",
    sourceId: AI_USER_ID,
    userProvenance: "CFT_IDAM",
    provenanceUserId: "cft-1",
    create: { userProvenance: "CFT_IDAM", provenanceUserId: "cft-1", email: "person@example.com", roles: "VERIFIED" },
    dates: DATES,
    subscriptions: SUBSCRIPTIONS,
    listTypes: LIST_TYPES,
    subscriptionSkips: {},
    subscriptionFailures: [MAPPING_FAILURES[0]],
    listTypeFailures: [MAPPING_FAILURES[1]],
    subscriptionCount: 3,
    ...overrides
  };
}

function updatePlan(overrides: Partial<WritePlan> = {}): WritePlan {
  const { create: _create, ...plan } = createPlan();
  return { ...plan, ogUserId: "og-1", subscriptions: [SUBSCRIPTIONS[1]], subscriptionSkips: { ALREADY_IN_OG_CATH: 1 }, ...overrides };
}

function recordingTarget(overrides: Partial<OgCathTarget> = {}) {
  const calls: string[] = [];
  const target: OgCathTarget = {
    readAll: vi.fn(),
    createUser: vi.fn(async () => {
      calls.push("create");
      return { kind: "created" as const, userId: NEW_OG_ID };
    }),
    updateDates: vi.fn(async () => {
      calls.push("dates");
      return { kind: "written" as const };
    }),
    createSubscription: vi.fn(async (subscription) => {
      calls.push(`subscription ${subscription.searchValue}`);
      return { kind: "written" as const };
    }),
    configureListTypes: vi.fn(async () => {
      calls.push("list types");
      return { kind: "written" as const };
    }),
    ...overrides
  };
  return { target, calls };
}

function context(target: OgCathTarget, overrides: { isDryRun?: boolean; requester?: MediaCreateRequester } = {}) {
  return { target, isDryRun: overrides.isDryRun ?? false, requester: overrides.requester ?? ADMIN, pace: vi.fn(async () => undefined) };
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((error: unknown) => error);
}

describe("writeUser", () => {
  describe("a user missing from OG CaTH", () => {
    it("should create it, set its dates, add each subscription, then its list types, each call paced", async () => {
      // Arrange
      const { target, calls } = recordingTarget();
      const writeContext = context(target);

      // Act
      const counts = await writeUser(createPlan(), writeContext);

      // Assert
      expect(calls).toEqual(["create", "dates", "subscription 1", "subscription T1", "list types"]);
      expect(writeContext.pace).toHaveBeenCalledTimes(5);
      expect(target.createUser).toHaveBeenCalledWith(createPlan().create, undefined);
      expect(target.updateDates).toHaveBeenCalledWith("CFT_IDAM", "cft-1", DATES);
      expect(target.createSubscription).toHaveBeenCalledWith({ ...SUBSCRIPTIONS[0], userId: NEW_OG_ID });
      expect(target.configureListTypes).toHaveBeenCalledWith(NEW_OG_ID, LIST_TYPES);
      expect(counts).toEqual({
        tallies: { USER: { migrated: 1, skipped: 0, failed: 0 }, SUBSCRIPTION: { migrated: 2, skipped: 0, failed: 1 } },
        skips: { USER: {}, SUBSCRIPTION: {} },
        failures: MAPPING_FAILURES,
        ogUserId: NEW_OG_ID
      });
    });

    it("should send the running admin's OG CaTH ID as requester for a PI_AAD create", async () => {
      // Arrange
      const { target } = recordingTarget();
      const plan = createPlan({ userProvenance: "PI_AAD", create: { ...createPlan().create!, userProvenance: "PI_AAD" } });

      // Act
      await writeUser(plan, context(target));

      // Assert
      expect(target.createUser).toHaveBeenCalledWith(plan.create, "og-admin");
    });

    it("should stop the run before any call when a PI_AAD create has no OG CaTH admin, in a dry run too", async () => {
      // Arrange
      const { target } = recordingTarget();
      const plan = createPlan({ userProvenance: "PI_AAD", create: { ...createPlan().create!, userProvenance: "PI_AAD" } });

      // Act
      const real = await caught(writeUser(plan, context(target, { requester: { kind: "not-og-admin" } })));
      const dry = await caught(writeUser(plan, context(target, { requester: { kind: "not-og-admin" }, isDryRun: true })));

      // Assert
      for (const error of [real, dry]) {
        expect(error).toBeInstanceOf(RunStoppedError);
        expect((error as RunStoppedError).stopReason).toBe("REQUESTER_NOT_OG_ADMIN");
      }
      expect(target.createUser).not.toHaveBeenCalled();
    });

    it("should need no requester for a CFT IDAM create", async () => {
      // Arrange
      const { target } = recordingTarget();

      // Act
      await writeUser(createPlan(), context(target, { requester: { kind: "not-og-admin" } }));

      // Assert
      expect(target.createUser).toHaveBeenCalledWith(createPlan().create, undefined);
    });

    it("should stop the run when PIP cannot find the requester", async () => {
      // Arrange
      const { target } = recordingTarget({ createUser: vi.fn(async () => ({ kind: "requester-not-found" as const })) });

      // Act
      const error = await caught(writeUser(createPlan(), context(target)));

      // Assert
      expect((error as RunStoppedError).stopReason).toBe("REQUESTER_NOT_OG_ADMIN");
      expect(target.updateDates).not.toHaveBeenCalled();
    });

    it("should fail a user PIP rejects as REJECTED_BY_OG_CATH with its fixed messages, writing nothing more", async () => {
      // Arrange
      const errorMessages = ["Invalid email provided. Should not be null, empty or badly formed.", "Invalid provenance and role combination provided"];
      const { target, calls } = recordingTarget({ createUser: vi.fn(async () => ({ kind: "rejected" as const, errorMessages })) });

      // Act
      const counts = await writeUser(createPlan(), context(target));

      // Assert
      expect(calls).toEqual([]);
      expect(counts).toEqual({
        tallies: { USER: { migrated: 0, skipped: 0, failed: 1 }, SUBSCRIPTION: { migrated: 0, skipped: 3, failed: 0 } },
        skips: { USER: {}, SUBSCRIPTION: { USER_NOT_MIGRATED: 3 } },
        failures: [{ recordType: "USER", sourceId: AI_USER_ID, reason: "REJECTED_BY_OG_CATH", detail: errorMessages.join("; ") }]
      });
    });

    it("should cut a long rejection to the column length, and name a rejection with no messages", async () => {
      // Arrange
      const { target } = recordingTarget({ createUser: vi.fn(async () => ({ kind: "rejected" as const, errorMessages: ["x".repeat(400)] })) });

      // Act
      const long = await writeUser(createPlan(), context(target));
      vi.mocked(target.createUser).mockResolvedValue({ kind: "rejected", errorMessages: [] });
      const empty = await writeUser(createPlan(), context(target));

      // Assert
      expect(long.failures[0].detail).toHaveLength(255);
      expect(empty.failures[0].detail).toBe("rejected");
    });

    it("should skip the sign-in call when AI CaTH has no date, and the list-type call when there are none", async () => {
      // Arrange
      const { target, calls } = recordingTarget();

      // Act
      await writeUser(createPlan({ dates: undefined, listTypes: undefined, subscriptions: [] }), context(target));

      // Assert
      expect(calls).toEqual(["create"]);
    });

    it("should let an uncertain create stop the run, with no retry and nothing more written", async () => {
      // Arrange
      const { target } = recordingTarget({ createUser: vi.fn().mockRejectedValue(new PipUnavailableError("unreachable")) });

      // Act
      const error = await caught(writeUser(createPlan(), context(target)));

      // Assert
      expect((error as PipUnavailableError).reason).toBe("unreachable");
      expect(target.createUser).toHaveBeenCalledTimes(1);
      expect(target.updateDates).not.toHaveBeenCalled();
    });
  });

  describe("a user already in OG CaTH", () => {
    it("should never create it: only the later dates, the missing subscriptions and the list types, against its own ID", async () => {
      // Arrange
      const { target, calls } = recordingTarget();

      // Act
      const counts = await writeUser(updatePlan(), context(target, { requester: { kind: "not-og-admin" } }));

      // Assert
      expect(target.createUser).not.toHaveBeenCalled();
      expect(calls).toEqual(["dates", "subscription T1", "list types"]);
      expect(target.createSubscription).toHaveBeenCalledWith({ ...SUBSCRIPTIONS[1], userId: "og-1" });
      expect(target.configureListTypes).toHaveBeenCalledWith("og-1", LIST_TYPES);
      expect(counts.tallies).toEqual({ USER: { migrated: 1, skipped: 0, failed: 0 }, SUBSCRIPTION: { migrated: 1, skipped: 1, failed: 1 } });
      expect(counts.skips.SUBSCRIPTION).toEqual({ ALREADY_IN_OG_CATH: 1 });
    });

    it("should fail the user as WRITE_FAILED when OG CaTH no longer has it, keeping what was written", async () => {
      // Arrange
      const { target, calls } = recordingTarget({
        createSubscription: vi.fn().mockResolvedValueOnce({ kind: "written" }).mockResolvedValueOnce({ kind: "not-found" })
      });
      const plan = updatePlan({ subscriptions: SUBSCRIPTIONS, subscriptionSkips: {} });

      // Act
      const counts = await writeUser(plan, context(target));

      // Assert
      expect(calls).toEqual(["dates"]);
      expect(target.configureListTypes).not.toHaveBeenCalled();
      expect(counts).toEqual({
        tallies: { USER: { migrated: 0, skipped: 0, failed: 1 }, SUBSCRIPTION: { migrated: 1, skipped: 1, failed: 1 } },
        skips: { USER: {}, SUBSCRIPTION: { USER_NOT_MIGRATED: 1 } },
        failures: [{ recordType: "USER", sourceId: AI_USER_ID, reason: "WRITE_FAILED", detail: "OG CaTH account not found" }, ...MAPPING_FAILURES],
        ogUserId: "og-1"
      });
    });

    it.each([
      { step: "dates", overrides: { updateDates: vi.fn(async () => ({ kind: "not-found" as const })) }, migrated: 0 },
      { step: "list types", overrides: { configureListTypes: vi.fn(async () => ({ kind: "not-found" as const })) }, migrated: 1 }
    ])("should fail the user when OG CaTH no longer has it at the $step", async ({ overrides, migrated }) => {
      // Arrange
      const { target } = recordingTarget(overrides);

      // Act
      const counts = await writeUser(updatePlan(), context(target));

      // Assert
      expect(counts.tallies.USER).toEqual({ migrated: 0, skipped: 0, failed: 1 });
      expect(counts.tallies.SUBSCRIPTION.migrated).toBe(migrated);
      expect(counts.failures[0]).toMatchObject({ reason: "WRITE_FAILED" });
    });

    it("should let a 403 or an unreachable PIP stop the run", async () => {
      // Arrange
      const { target } = recordingTarget({ createSubscription: vi.fn().mockRejectedValue(new PipUnavailableError("not-authorised")) });

      // Act & Assert
      expect(((await caught(writeUser(updatePlan(), context(target)))) as PipUnavailableError).reason).toBe("not-authorised");
    });
  });

  describe("a dry run", () => {
    it("should make no call and count the plan as it would be written", async () => {
      // Arrange
      const { target, calls } = recordingTarget();

      // Act
      const created = await writeUser(createPlan(), context(target, { isDryRun: true }));
      const updated = await writeUser(updatePlan(), context(target, { isDryRun: true }));

      // Assert
      expect(calls).toEqual([]);
      expect(created.tallies).toEqual({ USER: { migrated: 1, skipped: 0, failed: 0 }, SUBSCRIPTION: { migrated: 2, skipped: 0, failed: 1 } });
      expect(updated.tallies).toEqual({ USER: { migrated: 1, skipped: 0, failed: 0 }, SUBSCRIPTION: { migrated: 1, skipped: 1, failed: 1 } });
    });
  });
});

describe("createPacer", () => {
  it("should space calls at least MIN_REQUEST_INTERVAL_MS apart, so at most 10 go a second", async () => {
    // Arrange
    let clock = 1_000;
    const sleep = vi.fn(async (ms: number) => {
      clock += ms;
    });
    const pace = createPacer(() => clock, sleep);

    // Act
    await pace();
    clock += 30;
    await pace();
    clock += 500;
    await pace();

    // Assert
    expect(MIN_REQUEST_INTERVAL_MS).toBe(100);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(70);
  });
});
