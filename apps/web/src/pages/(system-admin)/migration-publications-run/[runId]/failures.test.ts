import { buildPublicationMigrationFailureCsv, publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./failures.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", () => ({
  buildPublicationMigrationFailureCsv: vi.fn(),
  publicationMigrationCy: { locale: "cy" },
  publicationMigrationEn: { locale: "en" }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("migration-publications-run failures CSV", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { runId: RUN_ID }, query: {} };
    res = { setHeader: vi.fn(), send: vi.fn(), render: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
  });

  it("should require the system admin role", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  it("should send every failure as a CSV attachment named after the run", async () => {
    // Arrange
    vi.mocked(buildPublicationMigrationFailureCsv).mockResolvedValue("OG CaTH artefact ID\r\na-1");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, publicationMigrationEn, undefined);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/csv; charset=utf-8");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-publications-${RUN_ID}.csv"`);
    expect(res.send).toHaveBeenCalledWith("OG CaTH artefact ID\r\na-1");
  });

  it("should narrow the CSV to one reason, in Welsh, naming the file after the reason", async () => {
    // Arrange
    req.query = { reason: "FILE_MISSING" };
    res.locals = { locale: "cy" };
    vi.mocked(buildPublicationMigrationFailureCsv).mockResolvedValue("csv");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, publicationMigrationCy, "FILE_MISSING");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-publications-${RUN_ID}-file_missing.csv"`);
  });

  it("should return a 404 page for a run or reason not found", async () => {
    // Arrange
    vi.mocked(buildPublicationMigrationFailureCsv).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
  });

  it("should return a 404 page for a repeated reason parameter without building a CSV", async () => {
    // Arrange
    req.query = { reason: ["A", "B"] };

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationMigrationFailureCsv).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
