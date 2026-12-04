import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findAdminIdentity } from "../../reverse-users/ai-cath-source.js";
import { addFixtureOgCathAdmin, inspectFixtureOgCathTarget, resetFixtureOgCathTarget } from "../../reverse-users/fixture-target.js";
import { isFixtureTargetActive } from "../../reverse-users/target-factory.js";
import { DELETE, GET, POST } from "./migration-fixture-target.js";

vi.mock("../../reverse-users/target-factory.js", () => ({ isFixtureTargetActive: vi.fn() }));
vi.mock("../../reverse-users/fixture-target.js", () => ({
  inspectFixtureOgCathTarget: vi.fn(() => [{ provenanceUserId: "E2E_REVERSE_changed" }]),
  resetFixtureOgCathTarget: vi.fn(),
  addFixtureOgCathAdmin: vi.fn(() => "og-admin-id")
}));
vi.mock("../../reverse-users/ai-cath-source.js", () => ({ findAdminIdentity: vi.fn() }));

const SIGNED_IN = { user: { id: "ai-admin-id", email: "admin@example.com" } } as unknown as Request;

describe("migration-fixture-target test-support route", () => {
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  });

  it("should return the fixture state when the target is the fixture", async () => {
    // Arrange
    vi.mocked(isFixtureTargetActive).mockReturnValue(true);

    // Act
    await GET({} as Request, res as Response);

    // Assert
    expect(res.json).toHaveBeenCalledWith({ target: "fixture", users: [{ provenanceUserId: "E2E_REVERSE_changed" }] });
    expect(res.status).not.toHaveBeenCalled();
  });

  it("should reset the fixture when the target is the fixture", async () => {
    // Arrange
    vi.mocked(isFixtureTargetActive).mockReturnValue(true);

    // Act
    await DELETE({} as Request, res as Response);

    // Assert
    expect(resetFixtureOgCathTarget).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ target: "fixture", reset: true });
  });

  it("should give the signed-in SSO admin an OG CaTH account in the fixture, from their AI CaTH sign-in identity", async () => {
    // Arrange
    vi.mocked(isFixtureTargetActive).mockReturnValue(true);
    vi.mocked(findAdminIdentity).mockResolvedValue({ userProvenance: "SSO", userProvenanceId: "entra-oid" });

    // Act
    await POST(SIGNED_IN, res as Response);

    // Assert
    expect(findAdminIdentity).toHaveBeenCalledWith("ai-admin-id");
    expect(addFixtureOgCathAdmin).toHaveBeenCalledWith({ provenanceUserId: "entra-oid", email: "admin@example.com" });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ target: "fixture", userId: "og-admin-id" });
  });

  it("should refuse to seed with no signed-in user", async () => {
    // Arrange
    vi.mocked(isFixtureTargetActive).mockReturnValue(true);

    // Act
    await POST({} as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(401);
    expect(addFixtureOgCathAdmin).not.toHaveBeenCalled();
  });

  it.each([
    { name: "not an SSO user", identity: { userProvenance: "PI_AAD", userProvenanceId: "b2c-1" } },
    { name: "not in AI CaTH", identity: null }
  ])("should refuse to seed a signed-in user who is $name", async ({ identity }) => {
    // Arrange
    vi.mocked(isFixtureTargetActive).mockReturnValue(true);
    vi.mocked(findAdminIdentity).mockResolvedValue(identity);

    // Act
    await POST(SIGNED_IN, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(400);
    expect(addFixtureOgCathAdmin).not.toHaveBeenCalled();
  });

  it.each([
    ["GET", GET],
    ["POST", POST],
    ["DELETE", DELETE]
  ])("should answer %s with a 404, touching nothing, when the target is not the fixture", async (_method, handler) => {
    // Arrange
    vi.mocked(isFixtureTargetActive).mockReturnValue(false);

    // Act
    await handler(SIGNED_IN, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(inspectFixtureOgCathTarget).not.toHaveBeenCalled();
    expect(resetFixtureOgCathTarget).not.toHaveBeenCalled();
    expect(addFixtureOgCathAdmin).not.toHaveBeenCalled();
  });
});
