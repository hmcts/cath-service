import { getRunExcel } from "@hmcts/location-migration";
import { errorViewsCy, errorViewsEn } from "@hmcts/web-core";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

vi.mock("@hmcts/location-migration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/location-migration")>();
  return { isRunId: actual.isRunId, getRunExcel: vi.fn() };
});

const RUN_ID = "0b0f3a7e-6a3c-4d43-9b1e-2f6f1a1c2d3e";
const EXCEL = Buffer.from("xlsx");

describe("migration-locations-download", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const handler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: { runId: RUN_ID } };
    res = { setHeader: vi.fn(), send: vi.fn(), render: vi.fn(), locals: {} };
    res.status = vi.fn().mockReturnValue(res);
  });

  it("should require the system admin role", () => {
    // Assert
    expect(GET).toHaveLength(2);
  });

  it("should send the stored Excel file as an uncached attachment named after the run's London start time and type", async () => {
    // Arrange
    vi.mocked(getRunExcel).mockResolvedValue({ excelFile: EXCEL, startedAt: new Date("2026-07-01T08:05:00Z"), isDryRun: true });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getRunExcel).toHaveBeenCalledWith(RUN_ID);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="location-migration-2026-07-01-0905-dry-run.xlsx"');
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(res.send).toHaveBeenCalledWith(EXCEL);
  });

  it("should name a migration run's file as a migration", async () => {
    // Arrange
    vi.mocked(getRunExcel).mockResolvedValue({ excelFile: EXCEL, startedAt: new Date("2026-12-03T00:30:00Z"), isDryRun: false });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="location-migration-2026-12-03-0030-migration.xlsx"');
  });

  it.each([[undefined], ["not-a-uuid"], [[RUN_ID, RUN_ID]]])("should return 404 without a lookup when the runId is %j", async (runId) => {
    // Arrange
    req.query = { runId } as Request["query"];

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(getRunExcel).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404", { en: errorViewsEn.error404, cy: errorViewsCy.error404, t: errorViewsEn.error404 });
  });

  it("should return 404 when the run has no file", async () => {
    // Arrange
    vi.mocked(getRunExcel).mockResolvedValue(null);

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.send).not.toHaveBeenCalled();
  });

  it("should render the 404 page content in Welsh when the locale is Welsh", async () => {
    // Arrange
    req.query = {};
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith("errors/404", expect.objectContaining({ t: errorViewsCy.error404 }));
  });
});
