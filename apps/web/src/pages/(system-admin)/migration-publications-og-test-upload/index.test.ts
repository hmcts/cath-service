import { isOgTestUploadEnabled, uploadOgTestPublications } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/migration")>()),
  isOgTestUploadEnabled: vi.fn(),
  uploadOgTestPublications: vi.fn()
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { MIGRATE_PUBLICATIONS_OG_TEST_UPLOAD: "Migrate publications OG test upload" }
}));

const TEMPLATE = "migration-publications-og-test-upload/index";
const RESULTS = [
  { listType: "CIVIL_DAILY_CAUSE_LIST", file: "civil-daily-cause-list/civilDailyCauseList.json", outcome: "UPLOADED" as const, artefactId: "og-1" },
  { listType: "ET_DAILY_LIST", file: "et-daily-list/etDailyList.json", outcome: "REJECTED" as const, status: 400, detail: "venueName is required" },
  { listType: "COP_DAILY_CAUSE_LIST", file: "cop-daily-cause-list/copDailyCauseList.json", outcome: "FETCH_FAILED" as const, detail: "HTTP 404" }
];

describe("migration-publications-og-test-upload page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isOgTestUploadEnabled).mockReturnValue(true);
    req = { session: {} as never, body: {} };
    res = { render: vi.fn(), redirect: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role on GET and POST", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  describe("POST", () => {
    it("should upload the test publications, keep the results, audit them and show them", async () => {
      // Arrange
      vi.mocked(uploadOgTestPublications).mockResolvedValue(RESULTS);

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.session?.migrationPublications?.ogTestUpload).toEqual({ uploadedAt: expect.any(String), results: RESULTS });
      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Migrate publications OG test upload",
        entityInfo: "Court: 138; Uploaded: 1 of 3"
      });
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications-og-test-upload");
    });

    it("should keep the Welsh language on the way to the results", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(uploadOgTestPublications).mockResolvedValue(RESULTS);

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications-og-test-upload?lng=cy");
    });

    it("should not upload anything when the test upload is not enabled", async () => {
      // Arrange
      vi.mocked(isOgTestUploadEnabled).mockReturnValue(false);

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(uploadOgTestPublications).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(404);
      expect(req.auditMetadata).toEqual({ shouldLog: false });
    });
  });

  describe("GET", () => {
    it("should show the latest upload's outcome for each list type", async () => {
      // Arrange
      req.session = { migrationPublications: { ogTestUpload: { uploadedAt: "2026-12-03T10:30:00Z", results: RESULTS } } } as never;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle }));
      const view = rendered();
      expect(view.introText).toContain("Aldershot Justice Centre (138)");
      expect(view.introText).toContain("3 December 2026 at 10:30");
      expect(view.summaryText).toBe("1 of 3 uploaded");
      expect(view.resultRows[0]).toEqual([
        { text: "CIVIL_DAILY_CAUSE_LIST" },
        { text: "civil-daily-cause-list/civilDailyCauseList.json" },
        { html: `<strong class="govuk-tag govuk-tag--green">${en.outcomes.UPLOADED}</strong>` },
        { text: "og-1" },
        { text: "" }
      ]);
      expect(view.resultRows[1][4]).toEqual({ text: "HTTP 400: venueName is required" });
      expect(view.resultRows[2][2].html).toContain(en.outcomes.FETCH_FAILED);
      expect(view.resultRows[2][4]).toEqual({ text: "HTTP 404" });
    });

    it("should render Welsh content", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      req.session = { migrationPublications: { ogTestUpload: { uploadedAt: "2026-12-03T10:30:00Z", results: RESULTS } } } as never;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toMatchObject({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" });
    });

    it("should go back to Migrate publications when nothing has been uploaded", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-publications");
    });

    it("should return a 404 page when the test upload is not enabled", async () => {
      // Arrange
      vi.mocked(isOgTestUploadEnabled).mockReturnValue(false);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404");
    });
  });
});
