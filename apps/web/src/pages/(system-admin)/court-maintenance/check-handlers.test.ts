import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { roleGuard } = vi.hoisted(() => ({ roleGuard: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()) }));

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => roleGuard),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/system-admin-pages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/system-admin-pages")>();
  return {
    ...actual,
    createCourt: vi.fn(),
    updateCourt: vi.fn(),
    getCourtReferences: vi.fn(),
    listRegions: vi.fn(),
    listJurisdictionsWithSubJurisdictions: vi.fn()
  };
});

const { courtMaintenanceCy, courtMaintenanceEn, createCourt, getCourtReferences, listJurisdictionsWithSubJurisdictions, listRegions, updateCourt } =
  await import("@hmcts/system-admin-pages");
const { createCourtCheckHandlers } = await import("./check-handlers.js");

const content = {
  en: { ...courtMaintenanceEn, pageTitle: "Check location details", submitButton: "Add court" },
  cy: { ...courtMaintenanceCy, pageTitle: "Gwirio", submitButton: "Ychwanegu llys" }
};

const COMPLETE_STATE = () => ({
  locationId: 390,
  locationIdInput: "390",
  name: "Newport Court",
  welshName: "Llys Casnewydd",
  email: "",
  contactNo: "",
  regionIds: [1],
  subJurisdictionIds: [7],
  newReferences: [],
  completedSteps: ["details", "regions", "subJurisdictions", "provenance"]
});

const SAVE_RESULT = { mode: "add" as const, locationId: 390, name: "Newport Court", welshName: "Llys Casnewydd", hasReference: false };

function lastHandler(handlers: RequestHandler[]) {
  return handlers[handlers.length - 1] as (req: Request, res: Response) => Promise<void>;
}

function buildRequest(session: Record<string, unknown> = {}, overrides: Partial<Request> = {}) {
  Object.defineProperty(session, "save", { value: vi.fn((callback: (error?: Error) => void) => callback()), enumerable: false, configurable: true });
  return { session, query: {}, body: {}, ...overrides } as unknown as Request & { auditMetadata?: unknown };
}

function buildResponse(locale = "en") {
  const res = { locals: { locale }, render: vi.fn(), redirect: vi.fn(), status: vi.fn() } as unknown as Response;
  vi.mocked(res.status).mockReturnValue(res);
  return res;
}

describe("court check handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listRegions).mockResolvedValue([{ regionId: 1, name: "Wales", welshName: "Cymru" }] as never);
    vi.mocked(listJurisdictionsWithSubJurisdictions).mockResolvedValue([
      { jurisdictionId: 4, name: "Crime", welshName: "Trosedd", subJurisdictions: [{ subJurisdictionId: 7, name: "Crown Court", welshName: "Llys y Goron" }] }
    ] as never);
    vi.mocked(getCourtReferences).mockResolvedValue([]);
  });

  describe("add mode", () => {
    const { GET, POST } = createCourtCheckHandlers("add", content);

    it("should put the role guard first", () => {
      // Assert
      expect(GET[0]).toBe(roleGuard);
      expect(POST[0]).toBe(roleGuard);
    });

    it("should send an incomplete journey to the first incomplete step", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: { completedSteps: ["details", "regions"] } }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-sub-jurisdictions");
    });

    it("should render a summary row for every answer", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: COMPLETE_STATE() }), res);

      // Assert
      const [template, options] = vi.mocked(res.render).mock.calls[0] as [string, { rows: { value: { text: string } }[]; backLink: string }];
      expect(template).toBe("add-court-check/index");
      expect(options.rows.map((row) => row.value.text)).toEqual(["390", "Newport Court", "Llys Casnewydd", "None", "None", "Wales", "Crown Court", "None"]);
      expect(options.backLink).toBe("/add-court-provenance");
    });

    it("should clear errors left from an earlier submit so a later Change link is not sent to that step", async () => {
      // Arrange
      const session = {
        addCourt: { ...COMPLETE_STATE(), pendingErrors: [{ field: "locationId", key: "locationIdInUse" }] }
      } as Record<string, unknown>;

      // Act
      await lastHandler(GET)(buildRequest(session), buildResponse());

      // Assert
      expect((session.addCourt as { pendingErrors?: unknown }).pendingErrors).toBeUndefined();
      expect(session.addCourt).toMatchObject({ name: "Newport Court", completedSteps: COMPLETE_STATE().completedSteps });
    });

    it("should save, record the audit entry, clear the journey and redirect with 303", async () => {
      // Arrange
      vi.mocked(createCourt).mockResolvedValue({ ok: true, result: SAVE_RESULT });
      const session = { addCourt: COMPLETE_STATE() } as Record<string, unknown>;
      const req = buildRequest(session);
      const res = buildResponse();

      // Act
      await lastHandler(POST)(req, res);

      // Assert
      expect(req.auditMetadata).toEqual({ shouldLog: true, action: "Add court", entityInfo: "Name: Newport Court, Location ID: 390" });
      expect(session.addCourt).toBeUndefined();
      expect(session.addCourtSuccess).toEqual(SAVE_RESULT);
      expect(res.redirect).toHaveBeenCalledWith(303, "/add-court-success");
    });

    it("should take the journey out of the stored session before saving so a second submit cannot save again", async () => {
      // Arrange
      const session = { addCourt: COMPLETE_STATE() } as Record<string, unknown>;
      const req = buildRequest(session);
      vi.mocked(createCourt).mockImplementation(async () => {
        expect(session.addCourt).toBeUndefined();
        expect(req.session.save).toHaveBeenCalled();
        return { ok: true, result: SAVE_RESULT };
      });

      // Act
      await lastHandler(POST)(req, buildResponse());

      // Assert
      expect(createCourt).toHaveBeenCalledOnce();
    });

    it("should send the admin back to the page with a clash and keep every answer", async () => {
      // Arrange
      const errors = [{ field: "welshName" as const, key: "welshNameInUse" as const }];
      vi.mocked(createCourt).mockResolvedValue({ ok: false, errors });
      const session = { addCourt: COMPLETE_STATE() } as Record<string, any>;
      const res = buildResponse("cy");

      // Act
      await lastHandler(POST)(buildRequest(session), res);

      // Assert
      expect(session.addCourt).toEqual({ ...COMPLETE_STATE(), pendingErrors: errors });
      expect(session.addCourtSuccess).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith("/add-court-details?change=true&lng=cy");
    });

    it("should render the save failure on the check page when saving throws", async () => {
      // Arrange
      vi.mocked(createCourt).mockRejectedValue(new Error("connection lost"));
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      const session = { addCourt: COMPLETE_STATE() } as Record<string, unknown>;
      const postRes = buildResponse();
      const res = buildResponse();
      const refreshRes = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session), postRes);
      await lastHandler(GET)(buildRequest(session), res);
      await lastHandler(GET)(buildRequest(session), refreshRes);

      // Assert
      expect(postRes.render).not.toHaveBeenCalled();
      expect(postRes.redirect).toHaveBeenCalledWith(303, "/add-court-check");
      expect(res.render).toHaveBeenCalledWith(
        "add-court-check/index",
        expect.objectContaining({ errors: [{ text: courtMaintenanceEn.errorMessages.saveFailed }] })
      );
      expect(refreshRes.render).toHaveBeenCalledWith("add-court-check/index", expect.objectContaining({ errors: undefined }));
      expect(session.addCourt).toBeDefined();
      expect(consoleError).toHaveBeenCalledWith("Failed to save court 390:", "connection lost");
      consoleError.mockRestore();
    });

    it("should send a second submit to the success page without saving or auditing again", async () => {
      // Arrange
      const req = buildRequest({ addCourtSuccess: SAVE_RESULT });
      const res = buildResponse("cy");

      // Act
      await lastHandler(POST)(req, res);

      // Assert
      expect(createCourt).not.toHaveBeenCalled();
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith(303, "/add-court-success?lng=cy");
    });

    it("should still send an incomplete journey to the first incomplete step on submit", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({ addCourt: { completedSteps: ["details"] } }), res);

      // Assert
      expect(createCourt).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/add-court-regions");
    });
  });

  describe("update mode", () => {
    const { GET, POST } = createCourtCheckHandlers("update", content);
    const updateState = () => ({ ...COMPLETE_STATE(), locationIdInput: undefined, removeReferenceIds: ["ref-1"] });

    it("should redirect to the search without journey state", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest(), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/update-court-search");
    });

    it("should list the references being removed", async () => {
      // Arrange
      vi.mocked(getCourtReferences).mockResolvedValue([
        { locationReferenceId: "ref-1", provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: "VENUE" }
      ]);
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: updateState() }), res);

      // Assert
      const options = vi.mocked(res.render).mock.calls[0][1] as { rows: { value: { text: string } }[] };
      expect(options.rows.at(-1)?.value.text).toBe("SNL, 1, Venue");
    });

    it("should record UPDATE_COURT after a successful save", async () => {
      // Arrange
      vi.mocked(updateCourt).mockResolvedValue({ ok: true, result: { ...SAVE_RESULT, mode: "update" } });
      const session = { updateCourt: updateState() } as Record<string, unknown>;
      const req = buildRequest(session);
      const res = buildResponse();

      // Act
      await lastHandler(POST)(req, res);

      // Assert
      expect(req.auditMetadata).toEqual(expect.objectContaining({ action: "Update court" }));
      expect(session.updateCourtSuccess).toEqual({ ...SAVE_RESULT, mode: "update" });
      expect(res.redirect).toHaveBeenCalledWith(303, "/update-court-success");
    });

    it("should render court not found when the court was deleted before submit", async () => {
      // Arrange
      vi.mocked(updateCourt).mockResolvedValue({ ok: false, errors: [{ field: "court", key: "courtNotFound" }] });
      const session = { updateCourt: updateState() } as Record<string, unknown>;
      const req = buildRequest(session);
      const res = buildResponse();

      // Act
      await lastHandler(POST)(req, res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("update-court-search/court-not-found", expect.anything());
      expect(session.updateCourt).toBeUndefined();
      expect(req.auditMetadata).toEqual({ shouldLog: false });
    });

    it("should render court not found on GET when the court has gone", async () => {
      // Arrange
      vi.mocked(getCourtReferences).mockResolvedValue(null);
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: updateState() }), res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
    });

    it("should send a reference clash back to the provenance page", async () => {
      // Arrange
      vi.mocked(updateCourt).mockResolvedValue({
        ok: false,
        errors: [{ field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff" } }]
      });
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({ updateCourt: updateState() }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/update-court-provenance?change=true");
    });
  });
});
