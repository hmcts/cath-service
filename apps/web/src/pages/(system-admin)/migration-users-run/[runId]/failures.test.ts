import { buildUserMigrationFailureCsv, migrationCy, migrationEn } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./failures.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", () => ({
  buildUserMigrationFailureCsv: vi.fn(),
  migrationCy: { locale: "cy" },
  migrationEn: { locale: "en" }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("migration-users-run failures CSV", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { runId: RUN_ID } };
    res = { setHeader: vi.fn(), send: vi.fn(), render: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
  });

  it("should require the system admin role", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  it("should send the failures as a CSV attachment named after the run", async () => {
    // Arrange
    vi.mocked(buildUserMigrationFailureCsv).mockResolvedValue("OG CaTH user ID\r\npip-5");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildUserMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, migrationEn);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/csv; charset=utf-8");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-users-${RUN_ID}.csv"`);
    expect(res.send).toHaveBeenCalledWith("OG CaTH user ID\r\npip-5");
  });

  it("should use Welsh headings and reasons for a Welsh admin", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(buildUserMigrationFailureCsv).mockResolvedValue("");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildUserMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, migrationCy);
  });

  it("should return a 404 page for an unknown run", async () => {
    // Arrange
    vi.mocked(buildUserMigrationFailureCsv).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
    expect(res.send).not.toHaveBeenCalled();
  });
});
