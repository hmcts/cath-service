import { deleteBlob } from "@hmcts/azure-blob";
import { prisma } from "@hmcts/postgres-prisma";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE } from "./migration-publications.js";

vi.mock("@hmcts/azure-blob", () => ({ CONTAINER: { ARTEFACT: "artefact", PUBLICATIONS: "publications" }, deleteBlob: vi.fn() }));
vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $transaction: vi.fn(async (operations: unknown[]) => Promise.all(operations)),
    artefact: { findMany: vi.fn(), deleteMany: vi.fn() },
    migrationRun: { deleteMany: vi.fn() }
  }
}));

const FIXTURE_ID = "e2e1484a-0000-4000-8000-000000000001";

describe("migration-publications route", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {} };
    res = { json: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis() };
    consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should delete the fixture artefacts, their blobs and the admin's publications runs", async () => {
    // Arrange
    req.body = { startedByEmail: " Admin@Example.com ", startedAfter: "2026-11-30T09:00:00.000Z" };
    vi.mocked(prisma.artefact.findMany).mockResolvedValue([{ artefactId: FIXTURE_ID }] as never);
    vi.mocked(prisma.artefact.deleteMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.migrationRun.deleteMany).mockResolvedValue({ count: 4 });

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    const ids = vi.mocked(prisma.artefact.deleteMany).mock.calls[0][0]?.where?.artefactId as { in: string[] };
    expect(ids.in).toHaveLength(99);
    expect(ids.in[0]).toBe(FIXTURE_ID);
    expect(ids.in[98]).toBe("e2e1484a-0000-4000-8000-000000000099");
    expect(deleteBlob).toHaveBeenCalledWith(FIXTURE_ID, "artefact");
    expect(deleteBlob).toHaveBeenCalledWith(`${FIXTURE_ID}.pdf`, "publications");
    expect(deleteBlob).toHaveBeenCalledWith(`${FIXTURE_ID}.xlsx`, "publications");
    expect(prisma.migrationRun.deleteMany).toHaveBeenCalledWith({
      where: {
        area: "PUBLICATIONS",
        startedByEmail: { equals: "Admin@Example.com", mode: "insensitive" },
        startedAt: { gte: new Date("2026-11-30T09:00:00.000Z") }
      }
    });
    expect(res.json).toHaveBeenCalledWith({ deletedArtefacts: 1, deletedRuns: 4 });
  });

  it.each([
    {},
    { startedByEmail: "admin@example.com" },
    { startedByEmail: " ", startedAfter: "2026-11-30" },
    { startedByEmail: "a@b.c", startedAfter: "not a date" }
  ])("should reject %j", async (body) => {
    // Arrange
    req.body = body;

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prisma.artefact.deleteMany).not.toHaveBeenCalled();
  });

  it("should report a failure as a server error", async () => {
    // Arrange
    req.body = { startedByEmail: "admin@example.com", startedAfter: "2026-11-30T09:00:00.000Z" };
    vi.mocked(prisma.artefact.findMany).mockRejectedValue(new Error("db down"));

    // Act
    await DELETE(req as Request, res as Response);

    // Assert
    expect(res.status).toHaveBeenCalledWith(500);
    expect(consoleSpy).toHaveBeenCalled();
  });
});
