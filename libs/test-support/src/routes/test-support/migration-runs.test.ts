import { prisma } from "@hmcts/postgres-prisma";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE } from "./migration-runs.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $transaction: vi.fn(async (operations: unknown[]) => Promise.all(operations)),
    user: { deleteMany: vi.fn() },
    migrationRun: { deleteMany: vi.fn() }
  }
}));

describe("migration-runs route", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {} };
    res = { json: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis() };
    consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should delete the fixture users and the admin's migration runs", async () => {
    // Arrange
    req.body = { startedByEmail: " Admin@Example.com ", startedAfter: "2026-11-30T09:00:00.000Z" };
    vi.mocked(prisma.user.deleteMany).mockResolvedValue({ count: 6 });
    vi.mocked(prisma.migrationRun.deleteMany).mockResolvedValue({ count: 3 });

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    expect(prisma.user.deleteMany).toHaveBeenCalledWith({ where: { userProvenanceId: { startsWith: "E2E_MIGRATION_" } } });
    expect(prisma.migrationRun.deleteMany).toHaveBeenCalledWith({
      where: { startedByEmail: { equals: "Admin@Example.com", mode: "insensitive" }, startedAt: { gte: new Date("2026-11-30T09:00:00.000Z") } }
    });
    expect(res.json).toHaveBeenCalledWith({ deletedUsers: 6, deletedRuns: 3 });
  });

  it.each([
    { area: "USERS", prefix: "E2E_MIGRATION_" },
    { area: "REVERSE_USERS", prefix: "E2E_REVERSE_" }
  ])("should delete only the $area runs and the users with its prefix when given an area", async ({ area, prefix }) => {
    // Arrange
    req.body = { startedByEmail: "admin@example.com", startedAfter: "2026-11-30T09:00:00.000Z", area };
    vi.mocked(prisma.user.deleteMany).mockResolvedValue({ count: 2 });
    vi.mocked(prisma.migrationRun.deleteMany).mockResolvedValue({ count: 1 });

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    expect(prisma.user.deleteMany).toHaveBeenCalledWith({ where: { userProvenanceId: { startsWith: prefix } } });
    expect(prisma.migrationRun.deleteMany).toHaveBeenCalledWith({
      where: { startedByEmail: { equals: "admin@example.com", mode: "insensitive" }, startedAt: { gte: new Date("2026-11-30T09:00:00.000Z") }, area }
    });
  });

  it("should reject an unknown area", async () => {
    // Arrange
    req.body = { startedByEmail: "admin@example.com", startedAfter: "2026-11-30T09:00:00Z", area: "PUBLICATIONS" };

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prisma.migrationRun.deleteMany).not.toHaveBeenCalled();
  });

  it.each([
    { startedByEmail: undefined, startedAfter: "2026-11-30T09:00:00Z" },
    { startedByEmail: "  ", startedAfter: "2026-11-30T09:00:00Z" },
    { startedByEmail: 42, startedAfter: "2026-11-30T09:00:00Z" },
    { startedByEmail: "admin@example.com", startedAfter: undefined },
    { startedByEmail: "admin@example.com", startedAfter: "not a date" }
  ])("should reject $startedByEmail started after $startedAfter", async (body) => {
    // Arrange
    req.body = body;

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prisma.user.deleteMany).not.toHaveBeenCalled();
  });

  it("should return 500 when the delete fails", async () => {
    // Arrange
    req.body = { startedByEmail: "admin@example.com", startedAfter: "2026-11-30T09:00:00Z" };
    vi.mocked(prisma.user.deleteMany).mockRejectedValue(new Error("db down"));

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(500);
    expect(consoleSpy).toHaveBeenCalled();
  });
});
