import { getMigrationUsers } from "@hmcts/pip-api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { createHttpUserSource } from "./http-source.js";

vi.mock("@hmcts/pip-api-client", () => ({
  getMigrationUsers: vi.fn()
}));

describe("http user source", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should pass the date range to OG CaTH under its own parameter names and return the users", async () => {
    // Arrange
    const users = [{ provenanceUserId: "a" }];
    vi.mocked(getMigrationUsers).mockResolvedValue({ kind: "users", users });

    // Act
    const result = await createHttpUserSource().fetchUsers({ lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-02-01" });

    // Assert
    expect(result).toBe(users);
    expect(getMigrationUsers).toHaveBeenCalledWith({ lastSignedInDateFrom: "2026-01-01", lastSignedInDateTo: "2026-02-01" }, "background");
  });

  it("should pass an interactive fetch through, so a web request fails fast", async () => {
    // Arrange
    vi.mocked(getMigrationUsers).mockResolvedValue({ kind: "users", users: [] });

    // Act
    await createHttpUserSource().fetchUsers({}, "interactive");

    // Assert
    expect(getMigrationUsers).toHaveBeenCalledWith({ lastSignedInDateFrom: undefined, lastSignedInDateTo: undefined }, "interactive");
  });

  it.each([
    { result: { kind: "not-configured" as const }, reason: "not-configured" },
    { result: { kind: "unauthorised" as const, status: 403 }, reason: "not-authorised" },
    { result: { kind: "unexpected-response" as const, status: 400 }, reason: "unexpected-response" },
    { result: { kind: "unavailable" as const, reason: "timeout" as const }, reason: "unreachable" }
  ])("should throw PipUnavailableError($reason) for $result.kind", async ({ result, reason }) => {
    // Arrange
    vi.mocked(getMigrationUsers).mockResolvedValue(result);

    // Act
    const error = await createHttpUserSource()
      .fetchUsers({})
      .catch((thrown: unknown) => thrown);

    // Assert
    expect(error).toBeInstanceOf(PipUnavailableError);
    expect((error as PipUnavailableError).reason).toBe(reason);
  });
});
