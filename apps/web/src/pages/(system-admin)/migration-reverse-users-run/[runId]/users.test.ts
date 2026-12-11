import { buildReverseUserMigrationWorkbook, migrationCy, migrationEn } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./users.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", () => ({
  buildReverseUserMigrationWorkbook: vi.fn(),
  migrationCy: { locale: "cy" },
  migrationEn: { locale: "en" }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("migration-reverse-users-run users Excel", () => {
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

  it("should send the workbook as an Excel attachment named after the run, not cached", async () => {
    // Arrange
    const workbook = Buffer.from("xlsx");
    vi.mocked(buildReverseUserMigrationWorkbook).mockResolvedValue(workbook);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildReverseUserMigrationWorkbook).toHaveBeenCalledWith(RUN_ID, migrationEn);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-reverse-users-${RUN_ID}.xlsx"`);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(res.send).toHaveBeenCalledWith(workbook);
  });

  it("should build the workbook in Welsh for a Welsh admin", async () => {
    // Arrange
    vi.mocked(buildReverseUserMigrationWorkbook).mockResolvedValue(Buffer.from("xlsx"));
    res.locals = { locale: "cy" };

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildReverseUserMigrationWorkbook).toHaveBeenCalledWith(RUN_ID, migrationCy);
  });

  it("should render not found for a run with no workbook", async () => {
    // Arrange
    vi.mocked(buildReverseUserMigrationWorkbook).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
    expect(res.send).not.toHaveBeenCalled();
  });
});
