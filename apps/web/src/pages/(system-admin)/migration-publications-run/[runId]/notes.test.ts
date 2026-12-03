import { buildPublicationMigrationNoteCsv, publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./notes.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", () => ({
  buildPublicationMigrationNoteCsv: vi.fn(),
  publicationMigrationCy: { locale: "cy" },
  publicationMigrationEn: { locale: "en" }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("migration-publications-run notes CSV", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { runId: RUN_ID }, query: { kind: "NOT_MIGRATED" } };
    res = { setHeader: vi.fn(), send: vi.fn(), render: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
  });

  it("should require the system admin role", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  it("should send every note of the kind as a CSV attachment named after the run and kind", async () => {
    // Arrange
    vi.mocked(buildPublicationMigrationNoteCsv).mockResolvedValue("OG CaTH artefact ID\r\na-6");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationMigrationNoteCsv).toHaveBeenCalledWith(RUN_ID, "NOT_MIGRATED", publicationMigrationEn, undefined);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/csv; charset=utf-8");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", `attachment; filename="migration-publications-${RUN_ID}-not_migrated.csv"`);
    expect(res.send).toHaveBeenCalledWith("OG CaTH artefact ID\r\na-6");
  });

  it("should narrow the CSV to one reason, in Welsh, naming the file after the kind and reason", async () => {
    // Arrange
    req.query = { kind: "TRANSFORMED", reason: "IAC_SESSION_CHANNEL" };
    res.locals = { locale: "cy" };
    vi.mocked(buildPublicationMigrationNoteCsv).mockResolvedValue("csv");

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationMigrationNoteCsv).toHaveBeenCalledWith(RUN_ID, "TRANSFORMED", publicationMigrationCy, "IAC_SESSION_CHANNEL");
    expect(res.setHeader).toHaveBeenCalledWith(
      "Content-Disposition",
      `attachment; filename="migration-publications-${RUN_ID}-transformed-iac_session_channel.csv"`
    );
  });

  it("should return a 404 page for a run, kind or reason not found", async () => {
    // Arrange
    vi.mocked(buildPublicationMigrationNoteCsv).mockResolvedValue(undefined);

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404");
  });

  it.each([
    ["no kind", {}],
    ["a repeated kind", { kind: ["NOT_MIGRATED", "TRANSFORMED"] }],
    ["a repeated reason", { kind: "NOT_MIGRATED", reason: ["A", "B"] }]
  ])("should return a 404 page for %s without building a CSV", async (_name, query) => {
    // Arrange
    req.query = query as Request["query"];

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(buildPublicationMigrationNoteCsv).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
