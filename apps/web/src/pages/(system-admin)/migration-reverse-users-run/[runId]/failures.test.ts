import { buildAreaFailureCsv } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./failures.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", () => ({
  buildAreaFailureCsv: vi.fn(),
  migrationCy: { locale: "cy" },
  migrationEn: { locale: "en" },
  REVERSE_USERS_AREA: { code: "REVERSE_USERS" }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("migration-reverse-users-run failures CSV", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { runId: RUN_ID }, query: {} };
    res = { setHeader: vi.fn(), send: vi.fn(), status: vi.fn().mockReturnThis(), render: vi.fn(), locals: { locale: "en" } };
  });

  it("should require the system admin role", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  it("should send every failure of the reverse run as a CSV download", async () => {
    // Arrange
    vi.mocked(buildAreaFailureCsv).mockResolvedValue("AI CaTH user ID,...");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildAreaFailureCsv).toHaveBeenCalledWith({ code: "REVERSE_USERS" }, RUN_ID, { locale: "en" }, undefined);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/csv; charset=utf-8");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-reverse-users-${RUN_ID}.csv"`);
    expect(res.send).toHaveBeenCalledWith("AI CaTH user ID,...");
  });

  it("should send one reason's failures, named after it, with Welsh headings in Welsh", async () => {
    // Arrange
    req.query = { reason: "REJECTED_BY_OG_CATH" };
    res.locals = { locale: "cy" };
    vi.mocked(buildAreaFailureCsv).mockResolvedValue("csv");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildAreaFailureCsv).toHaveBeenCalledWith({ code: "REVERSE_USERS" }, RUN_ID, { locale: "cy" }, "REJECTED_BY_OG_CATH");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-reverse-users-${RUN_ID}-rejected_by_og_cath.csv"`);
  });

  it.each([
    { name: "a run that is not found, or a reason with no failures", query: {} },
    { name: "a repeated reason parameter", query: { reason: ["A", "B"] } }
  ])("should 404 $name", async ({ query }) => {
    // Arrange
    req.query = query as Request["query"];
    vi.mocked(buildAreaFailureCsv).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.send).not.toHaveBeenCalled();
  });
});
