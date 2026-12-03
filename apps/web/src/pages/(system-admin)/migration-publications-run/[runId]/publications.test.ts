import { buildPublicationRunWorkbook, publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./publications.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", () => ({
  buildPublicationRunWorkbook: vi.fn(),
  publicationMigrationCy: { locale: "cy" },
  publicationMigrationEn: { locale: "en" }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("migration-publications-run publications Excel", () => {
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

  it("should send the run's publications as an Excel attachment named after the run", async () => {
    // Arrange
    const workbook = Buffer.from("xlsx");
    vi.mocked(buildPublicationRunWorkbook).mockResolvedValue(workbook);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationRunWorkbook).toHaveBeenCalledWith(RUN_ID, publicationMigrationEn);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-publications-${RUN_ID}-publications.xlsx"`);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(res.send).toHaveBeenCalledWith(workbook);
  });

  it("should build the workbook in Welsh", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(buildPublicationRunWorkbook).mockResolvedValue(Buffer.from("xlsx"));

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationRunWorkbook).toHaveBeenCalledWith(RUN_ID, publicationMigrationCy);
  });

  it("should return a 404 page for a run that is not a publications run", async () => {
    // Arrange
    vi.mocked(buildPublicationRunWorkbook).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
    expect(res.send).not.toHaveBeenCalled();
  });
});
