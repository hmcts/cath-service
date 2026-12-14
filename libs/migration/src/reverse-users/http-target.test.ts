import { configurePipListTypes, createPipSubscription, createPiUser, getMigrationUsers, updatePiUserDates } from "@hmcts/pip-api-client";
import { describe, expect, it, vi } from "vitest";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { createHttpOgCathTarget } from "./http-target.js";

vi.mock("@hmcts/pip-api-client", () => ({
  getMigrationUsers: vi.fn(),
  createPiUser: vi.fn(),
  updatePiUserDates: vi.fn(),
  createPipSubscription: vi.fn(),
  configurePipListTypes: vi.fn()
}));

const NEW_USER = { userProvenance: "PI_AAD", provenanceUserId: "b2c-1", email: "person@example.com", roles: "VERIFIED" };
const SUBSCRIPTION = { channel: "EMAIL" as const, searchType: "LOCATION_ID", searchValue: "1", userId: "og-1" };
const LIST_TYPES = { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] };
const SIGNED_IN = new Date("2001-01-20T09:00:00Z");

const FAILURES = [
  { result: { kind: "not-configured" as const }, reason: "not-configured" },
  { result: { kind: "unauthorised" as const, status: 403 }, reason: "not-authorised" },
  { result: { kind: "unexpected-response" as const, status: 400 }, reason: "unexpected-response" },
  { result: { kind: "unavailable" as const, reason: "timeout" as const }, reason: "unreachable" }
];

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((error: unknown) => error);
}

function expectUnavailable(error: unknown, reason: string) {
  expect(error).toBeInstanceOf(PipUnavailableError);
  expect((error as PipUnavailableError).reason).toBe(reason);
}

describe("createHttpOgCathTarget", () => {
  it("should read every OG CaTH user with no date filter, in the background mode", async () => {
    // Arrange
    vi.mocked(getMigrationUsers).mockResolvedValue({ kind: "users", users: [{ provenanceUserId: "p-1" }] });

    // Act
    const users = await createHttpOgCathTarget().readAll();

    // Assert
    expect(users).toEqual([{ provenanceUserId: "p-1" }]);
    expect(getMigrationUsers).toHaveBeenCalledWith({}, "background");
  });

  it.each(FAILURES)("should throw PipUnavailableError($reason) when the read gives $result.kind", async ({ result, reason }) => {
    // Arrange
    vi.mocked(getMigrationUsers).mockResolvedValue(result);

    // Act & Assert
    expectUnavailable(await caught(createHttpOgCathTarget().readAll()), reason);
  });

  it.each([
    { kind: "created" as const, userId: "og-new" },
    { kind: "rejected" as const, errorMessages: ["Invalid provenance and role combination provided"] },
    { kind: "requester-not-found" as const }
  ])("should create a user with the requester and return PIP's $kind outcome", async (result) => {
    // Arrange
    vi.mocked(createPiUser).mockResolvedValue(result);

    // Act
    const returned = await createHttpOgCathTarget().createUser(NEW_USER, "admin-og-id");

    // Assert
    expect(returned).toEqual(result);
    expect(createPiUser).toHaveBeenCalledWith(NEW_USER, { requesterId: "admin-og-id" });
  });

  it.each(FAILURES)("should throw PipUnavailableError($reason) when the create gives $result.kind", async ({ result, reason }) => {
    // Arrange
    vi.mocked(createPiUser).mockResolvedValue(result);

    // Act & Assert
    expectUnavailable(await caught(createHttpOgCathTarget().createUser(NEW_USER, undefined)), reason);
  });

  it("should pass each update through and return written or not-found", async () => {
    // Arrange
    vi.mocked(updatePiUserDates).mockResolvedValue({ kind: "written" });
    vi.mocked(createPipSubscription).mockResolvedValue({ kind: "not-found" });
    vi.mocked(configurePipListTypes).mockResolvedValue({ kind: "written" });
    const target = createHttpOgCathTarget();

    // Act
    const signedIn = await target.updateDates("CFT_IDAM", "cft-1", { lastSignedInDate: SIGNED_IN });
    const subscribed = await target.createSubscription(SUBSCRIPTION);
    const configured = await target.configureListTypes("og-1", LIST_TYPES);

    // Assert
    expect([signedIn, subscribed, configured]).toEqual([{ kind: "written" }, { kind: "not-found" }, { kind: "written" }]);
    expect(updatePiUserDates).toHaveBeenCalledWith("CFT_IDAM", "cft-1", { lastSignedInDate: SIGNED_IN });
    expect(createPipSubscription).toHaveBeenCalledWith(SUBSCRIPTION);
    expect(configurePipListTypes).toHaveBeenCalledWith("og-1", LIST_TYPES);
  });

  it.each(FAILURES)("should throw PipUnavailableError($reason) when an update gives $result.kind", async ({ result, reason }) => {
    // Arrange
    vi.mocked(updatePiUserDates).mockResolvedValue(result);
    vi.mocked(createPipSubscription).mockResolvedValue(result);
    vi.mocked(configurePipListTypes).mockResolvedValue(result);
    const target = createHttpOgCathTarget();

    // Act & Assert
    expectUnavailable(await caught(target.updateDates("CFT_IDAM", "cft-1", { lastSignedInDate: SIGNED_IN })), reason);
    expectUnavailable(await caught(target.createSubscription(SUBSCRIPTION)), reason);
    expectUnavailable(await caught(target.configureListTypes("og-1", LIST_TYPES)), reason);
  });
});
