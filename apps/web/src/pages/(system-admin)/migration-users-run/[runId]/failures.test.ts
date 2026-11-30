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
    req = { params: { runId: RUN_ID }, query: {} };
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
    expect(buildUserMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, migrationEn, undefined);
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
    expect(buildUserMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, migrationCy, undefined);
  });

  it("should send one reason's failures, named after the run and the reason", async () => {
    // Arrange
    req.query = { reason: "LOCATION_NOT_FOUND" };
    vi.mocked(buildUserMigrationFailureCsv).mockResolvedValue("OG CaTH user ID\r\npip-2");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildUserMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, migrationEn, "LOCATION_NOT_FOUND");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/csv; charset=utf-8");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-users-${RUN_ID}-location_not_found.csv"`);
    expect(res.send).toHaveBeenCalledWith("OG CaTH user ID\r\npip-2");
  });

  it("should send every failure when the reason is empty", async () => {
    // Arrange
    req.query = { reason: "" };
    vi.mocked(buildUserMigrationFailureCsv).mockResolvedValue("csv");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildUserMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, migrationEn, undefined);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-users-${RUN_ID}.csv"`);
  });

  it("should return a 404 page for a reason with no failures in the run", async () => {
    // Arrange
    req.query = { reason: "NOT_A_REASON" };
    vi.mocked(buildUserMigrationFailureCsv).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildUserMigrationFailureCsv).toHaveBeenCalledWith(RUN_ID, migrationEn, "NOT_A_REASON");
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
    expect(res.setHeader).not.toHaveBeenCalled();
    expect(res.send).not.toHaveBeenCalled();
  });

  it("should return a 404 page for a repeated reason without building a CSV", async () => {
    // Arrange
    req.query = { reason: ["UNMAPPED_ROLE", "WRITE_FAILED"] };

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildUserMigrationFailureCsv).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.send).not.toHaveBeenCalled();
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
