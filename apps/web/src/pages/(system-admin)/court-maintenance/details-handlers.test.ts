import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { roleGuard } = vi.hoisted(() => ({ roleGuard: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()) }));

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => roleGuard),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/system-admin-pages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/system-admin-pages")>();
  return { ...actual, getHighestLocationId: vi.fn(), validateCourtDetailsStep: vi.fn() };
});

const { requireRole } = await import("@hmcts/auth");
const { courtMaintenanceCy, courtMaintenanceEn, getHighestLocationId, validateCourtDetailsStep } = await import("@hmcts/system-admin-pages");
const { createCourtDetailsHandlers } = await import("./details-handlers.js");

const en = { ...courtMaintenanceEn, pageTitle: "Add", heading: (name: string) => `Update ${name}` };
const cy = { ...courtMaintenanceCy, pageTitle: "Ychwanegu", heading: (name: string) => `Diweddaru ${name}` };

const VALID_BODY = { locationId: "390", name: " Newport  Court ", welshName: "Llys Casnewydd", email: "", contactNo: "0123" };

function lastHandler(handlers: RequestHandler[]) {
  return handlers[handlers.length - 1] as (req: Request, res: Response) => Promise<void>;
}

function buildRequest(session: Record<string, unknown> = {}, overrides: Partial<Request> = {}) {
  return { session, query: {}, body: {}, ...overrides } as unknown as Request;
}

function buildResponse(locale = "en") {
  const res = { locals: { locale }, render: vi.fn(), redirect: vi.fn(), status: vi.fn() } as unknown as Response;
  vi.mocked(res.status).mockReturnValue(res);
  return res;
}

describe("court details handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getHighestLocationId).mockResolvedValue(389);
    vi.mocked(validateCourtDetailsStep).mockResolvedValue([]);
  });

  it("should put the system admin role guard first on GET and POST", () => {
    // Act
    const { GET, POST } = createCourtDetailsHandlers("add", { en, cy });

    // Assert
    expect(requireRole).toHaveBeenCalledWith(["SYSTEM_ADMIN"]);
    expect(GET[0]).toBe(roleGuard);
    expect(POST[0]).toBe(roleGuard);
  });

  describe("add mode GET", () => {
    const { GET } = createCourtDetailsHandlers("add", { en, cy });

    it("should reset the journey and redirect when starting a new journey", async () => {
      // Arrange
      const session = { addCourt: { completedSteps: ["details"], name: "Old" }, addCourtSuccess: { locationId: 1 } };
      const req = buildRequest(session, { query: { new: "true" } } as Partial<Request>);
      const res = buildResponse();

      // Act
      await lastHandler(GET)(req, res);

      // Assert
      expect(session).toEqual({ addCourt: { completedSteps: [] } });
      expect(res.redirect).toHaveBeenCalledWith("/add-court-details");
    });

    it("should keep Welsh on the reset redirect", async () => {
      // Arrange
      const req = buildRequest({}, { query: { new: "true" } } as Partial<Request>);
      const res = buildResponse("cy");

      // Act
      await lastHandler(GET)(req, res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-details?lng=cy");
    });

    it("should create a journey and render the highest ID hint", async () => {
      // Arrange
      const session: Record<string, unknown> = {};
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest(session), res);

      // Assert
      expect(session.addCourt).toEqual({ completedSteps: [] });
      expect(res.render).toHaveBeenCalledWith(
        "add-court-details/index",
        expect.objectContaining({
          mode: "add",
          locationIdHint: "The highest location ID in use is 389",
          errors: undefined,
          backLink: "/reference-data"
        })
      );
    });

    it("should say no IDs are in use when the table is empty", async () => {
      // Arrange
      vi.mocked(getHighestLocationId).mockResolvedValue(null);
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest(), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith("add-court-details/index", expect.objectContaining({ locationIdHint: en.details.locationIdHintNone }));
    });

    it("should show pending errors from the check page with the stored answers", async () => {
      // Arrange
      const session = {
        addCourt: {
          locationId: 1,
          locationIdInput: "1",
          name: "Court",
          completedSteps: ["details", "regions", "subJurisdictions", "provenance"],
          pendingErrors: [{ field: "locationId", key: "locationIdInUse", params: { locationId: 1, courtName: "Cardiff" } }]
        }
      };
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest(session, { query: { change: "true" } } as Partial<Request>), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "add-court-details/index",
        expect.objectContaining({
          errors: [{ text: "Location ID 1 is already used by Cardiff", href: "#locationId" }],
          data: expect.objectContaining({ locationIdInput: "1", name: "Court" }),
          isChanging: true,
          backLink: "/add-court-check"
        })
      );
    });
  });

  describe("add mode POST", () => {
    const { GET, POST } = createCourtDetailsHandlers("add", { en, cy });

    it("should save the answers and go to the regions page", async () => {
      // Arrange
      const session = { addCourt: { completedSteps: [] } };
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: VALID_BODY }), res);

      // Assert
      expect(session.addCourt).toEqual({
        completedSteps: ["details"],
        locationId: 390,
        locationIdInput: "390",
        name: "Newport Court",
        welshName: "Llys Casnewydd",
        email: "",
        contactNo: "0123",
        pendingErrors: undefined
      });
      expect(res.redirect).toHaveBeenCalledWith("/add-court-regions");
    });

    it("should return to the check page after a change", async () => {
      // Arrange
      const session = { addCourt: { completedSteps: ["details", "regions", "subJurisdictions", "provenance"] } };
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { ...VALID_BODY, change: "true" } }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-check");
    });

    it("should redirect back to the page and show the errors and posted values once, keeping the answers unchanged", async () => {
      // Arrange
      vi.mocked(validateCourtDetailsStep).mockResolvedValue([
        { field: "locationId", key: "locationIdInUse", params: { locationId: 390, courtName: "Cardiff" } }
      ]);
      const session = { addCourt: { completedSteps: [] } } as Record<string, any>;
      const postRes = buildResponse();
      const getRes = buildResponse();
      const refreshRes = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: VALID_BODY }), postRes);
      await lastHandler(GET)(buildRequest(session), getRes);
      await lastHandler(GET)(buildRequest(session), refreshRes);

      // Assert
      expect(session.addCourt).toEqual({ completedSteps: [] });
      expect(postRes.render).not.toHaveBeenCalled();
      expect(postRes.redirect).toHaveBeenCalledWith(303, "/add-court-details");
      expect(getRes.render).toHaveBeenCalledWith(
        "add-court-details/index",
        expect.objectContaining({
          errors: [{ text: "Location ID 390 is already used by Cardiff", href: "#locationId" }],
          fieldErrors: { locationId: { text: "Location ID 390 is already used by Cardiff" } },
          data: { locationIdInput: "390", name: "Newport Court", welshName: "Llys Casnewydd", email: "", contactNo: "0123" }
        })
      );
      expect(refreshRes.render).toHaveBeenCalledWith("add-court-details/index", expect.objectContaining({ errors: undefined }));
    });

    it("should keep the change flag and the Welsh locale when redirecting back with errors", async () => {
      // Arrange
      vi.mocked(validateCourtDetailsStep).mockResolvedValue([{ field: "name", key: "nameRequired" }]);
      const session = { addCourt: { completedSteps: ["details"] } };
      const res = buildResponse("cy");

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { ...VALID_BODY, change: "true" } }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith(303, "/add-court-details?change=true&lng=cy");
    });

    it("should redirect to the first page when the journey has not started", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({}, { body: VALID_BODY }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-details");
      expect(validateCourtDetailsStep).not.toHaveBeenCalled();
    });
  });

  describe("update mode", () => {
    const { GET, POST } = createCourtDetailsHandlers("update", { en, cy });
    const updateState = () => ({
      locationId: 390,
      originalName: "Newport Court",
      name: "Newport Court",
      welshName: "Llys Casnewydd",
      email: "",
      contactNo: "",
      completedSteps: ["details", "regions", "subJurisdictions"]
    });

    it("should redirect to the search without journey state", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest(), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/update-court-search");
    });

    it("should render the court's details with the location ID as text", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: updateState() }), res);

      // Assert
      expect(getHighestLocationId).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(
        "add-court-details/index",
        expect.objectContaining({ mode: "update", heading: "Update Newport Court", locationId: 390, backLink: "/update-court-search" })
      );
    });

    it("should ignore a posted location ID and keep the court's own ID", async () => {
      // Arrange
      const session = { updateCourt: updateState() };
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { ...VALID_BODY, locationId: "1", contactNo: "" } }), res);

      // Assert
      expect(validateCourtDetailsStep).toHaveBeenCalledWith(expect.objectContaining({ locationIdInput: "" }), "update", 390);
      expect(session.updateCourt.locationId).toBe(390);
      expect(session.updateCourt.contactNo).toBe("");
      expect(res.redirect).toHaveBeenCalledWith("/update-court-regions");
    });

    it("should render court not found and clear the journey when the court has gone", async () => {
      // Arrange
      vi.mocked(validateCourtDetailsStep).mockResolvedValue([{ field: "court", key: "courtNotFound" }]);
      const session: Record<string, unknown> = { updateCourt: updateState() };
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: VALID_BODY }), res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("update-court-search/court-not-found", expect.objectContaining({ t: courtMaintenanceEn }));
      expect(session.updateCourt).toBeUndefined();
    });
  });
});
