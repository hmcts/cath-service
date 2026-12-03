import { beforeEach, describe, expect, it, vi } from "vitest";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { createFixtureUserSource } from "./fixture-source.js";
import { previewUserMigration } from "./preview.js";
import { createUserSource } from "./source-factory.js";

vi.mock("./source-factory.js", () => ({ createUserSource: vi.fn() }));

describe("previewUserMigration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createUserSource).mockReturnValue(createFixtureUserSource());
  });

  it("should count every user and subscription for all users", async () => {
    expect(await previewUserMigration({ scope: "ALL" })).toEqual({ kind: "ready", counts: { users: 8, subscriptions: 12 } });
  });

  it("should count the users in the date range", async () => {
    expect(await previewUserMigration({ scope: "DATE_RANGE", lastSignedInFrom: "2026-01-15", lastSignedInTo: "2026-02-01" })).toEqual({
      kind: "ready",
      counts: { users: 3, subscriptions: 4 }
    });
  });

  it("should preview an individual user and their subscriptions", async () => {
    // Act
    const result = await previewUserMigration({ scope: "INDIVIDUAL", query: "e2e00000-0000-4000-8000-000000000001" });

    // Assert
    expect(result).toEqual({
      kind: "ready",
      counts: { users: 1, subscriptions: 2 },
      user: {
        userId: "e2e00000-0000-4000-8000-000000000001",
        email: "e2e-migration-verified@test.hmcts.net",
        name: "Ellis Example",
        role: "VERIFIED",
        provenance: "PI_AAD",
        lastSignedInDate: "2026-01-15T09:00:00Z",
        subscriptions: [
          { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "9001", description: "Test Court Alpha" },
          { channel: "EMAIL", searchType: "CASE_NUMBER", searchValue: "E2E-MIG-001", description: "E2E Migration v Fixture" }
        ]
      }
    });
  });

  it("should fill in a user with no name, role or subscriptions", async () => {
    // Arrange
    vi.mocked(createUserSource).mockReturnValue({ fetchUsers: async () => [{ provenanceUserId: "p", email: "a@b.com" }] });

    // Act
    const result = await previewUserMigration({ scope: "INDIVIDUAL", query: "a@b.com" });

    // Assert
    expect(result).toEqual(
      expect.objectContaining({ user: { userId: "", email: "a@b.com", name: "", role: "", provenance: "", lastSignedInDate: undefined, subscriptions: [] } })
    );
  });

  it("should report an individual user who is not in OG CaTH", async () => {
    expect(await previewUserMigration({ scope: "INDIVIDUAL", query: "nobody@test.hmcts.net" })).toEqual({ kind: "not-found" });
  });

  it("should report an email that more than one user has", async () => {
    expect(await previewUserMigration({ scope: "INDIVIDUAL", query: "e2e-migration-shared@test.hmcts.net" })).toEqual({ kind: "ambiguous" });
  });

  it("should report when OG CaTH cannot be reached", async () => {
    // Arrange
    vi.mocked(createUserSource).mockReturnValue({
      fetchUsers: async () => {
        throw new PipUnavailableError("unreachable");
      }
    });

    // Act & Assert
    expect(await previewUserMigration({ scope: "ALL" })).toEqual({ kind: "unavailable" });
  });

  it("should rethrow an unexpected error", async () => {
    // Arrange
    vi.mocked(createUserSource).mockReturnValue({
      fetchUsers: async () => {
        throw new Error("boom");
      }
    });

    // Act & Assert
    await expect(previewUserMigration({ scope: "ALL" })).rejects.toThrow("boom");
  });

  it("should fetch interactively, because it runs inside the confirmation page request", async () => {
    // Arrange
    const fetchUsers = vi.fn(async () => []);
    vi.mocked(createUserSource).mockReturnValue({ fetchUsers });

    // Act
    await previewUserMigration({ scope: "ALL" });

    // Assert
    expect(fetchUsers).toHaveBeenCalledWith({}, "interactive");
  });

  it("should report when the source is not configured", async () => {
    // Arrange
    vi.mocked(createUserSource).mockReturnValue(undefined);

    // Act & Assert
    expect(await previewUserMigration({ scope: "ALL" })).toEqual({ kind: "not-configured" });
  });
});
