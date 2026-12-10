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
    listRegions: vi.fn(),
    listJurisdictionsWithSubJurisdictions: vi.fn(),
    validateRegionsStep: vi.fn(),
    validateSubJurisdictionsStep: vi.fn()
  };
});

const { courtMaintenanceCy, courtMaintenanceEn, listJurisdictionsWithSubJurisdictions, listRegions, validateRegionsStep, validateSubJurisdictionsStep } =
  await import("@hmcts/system-admin-pages");
const { createCourtRegionsHandlers } = await import("./regions-handlers.js");
const { createCourtSubJurisdictionsHandlers } = await import("./sub-jurisdictions-handlers.js");

const content = {
  en: { ...courtMaintenanceEn, pageTitle: "Regions" },
  cy: { ...courtMaintenanceCy, pageTitle: "Rhanbarthau" }
};

const REGIONS = [
  { regionId: 1, name: "Wales", welshName: "Cymru" },
  { regionId: 2, name: "London", welshName: "Llundain" }
];

const JURISDICTIONS = [
  {
    jurisdictionId: 4,
    name: "Crime",
    welshName: "Trosedd",
    subJurisdictions: [{ subJurisdictionId: 7, name: "Crown Court", welshName: "Llys y Goron", jurisdictionId: 4 }]
  }
];

function lastHandler(handlers: RequestHandler[]) {
  return handlers[handlers.length - 1] as (req: Request, res: Response) => Promise<void>;
}

function buildRequest(session: Record<string, unknown> = {}, overrides: Partial<Request> = {}) {
  return { session, query: {}, body: {}, ...overrides } as unknown as Request;
}

function buildResponse(locale = "en") {
  return { locals: { locale }, render: vi.fn(), redirect: vi.fn() } as unknown as Response;
}

describe("court selection handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listRegions).mockResolvedValue(REGIONS as never);
    vi.mocked(listJurisdictionsWithSubJurisdictions).mockResolvedValue(JURISDICTIONS as never);
    vi.mocked(validateRegionsStep).mockResolvedValue([]);
    vi.mocked(validateSubJurisdictionsStep).mockResolvedValue([]);
  });

  describe("regions", () => {
    const { GET, POST } = createCourtRegionsHandlers("add", content);

    it("should put the role guard first", () => {
      // Assert
      expect(GET[0]).toBe(roleGuard);
      expect(POST[0]).toBe(roleGuard);
    });

    it("should send a deep link without journey state to the first page", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest(), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-details");
    });

    it("should send a skipped details page back to it", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: { completedSteps: [] } }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-details");
    });

    it("should render the checkboxes with the saved choices in Welsh", async () => {
      // Arrange
      const res = buildResponse("cy");

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: { completedSteps: ["details"], regionIds: [2] } }), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "add-court-regions/index",
        expect.objectContaining({
          t: content.cy,
          items: [
            { value: "1", text: "Cymru", checked: false },
            { value: "2", text: "Llundain", checked: true }
          ],
          backLink: "/add-court-details"
        })
      );
    });

    it("should turn a single ticked box into a list and go to the next step", async () => {
      // Arrange
      const session = { addCourt: { completedSteps: ["details"] } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { regionIds: "2" } }), res);

      // Assert
      expect(validateRegionsStep).toHaveBeenCalledWith([2]);
      expect(session.addCourt.regionIds).toEqual([2]);
      expect(session.addCourt.completedSteps).toEqual(["details", "regions"]);
      expect(res.redirect).toHaveBeenCalledWith("/add-court-sub-jurisdictions");
    });

    it("should show the fieldset error when nothing is ticked", async () => {
      // Arrange
      vi.mocked(validateRegionsStep).mockResolvedValue([{ field: "regionIds", key: "regionsRequired" }]);
      const session = { addCourt: { completedSteps: ["details"] } } as Record<string, any>;
      const postRes = buildResponse();
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: {} }), postRes);
      await lastHandler(GET)(buildRequest(session), res);

      // Assert
      expect(session.addCourt.regionIds).toBeUndefined();
      expect(postRes.render).not.toHaveBeenCalled();
      expect(postRes.redirect).toHaveBeenCalledWith(303, "/add-court-regions");
      expect(res.render).toHaveBeenCalledWith(
        "add-court-regions/index",
        expect.objectContaining({
          errors: [{ text: "Select at least one region", href: "#regionIds" }],
          fieldErrors: { regionIds: { text: "Select at least one region" } }
        })
      );
    });

    it("should reject a tampered region ID without saving", async () => {
      // Arrange
      vi.mocked(validateRegionsStep).mockResolvedValue([{ field: "regionIds", key: "regionUnknown" }]);
      const session = { addCourt: { completedSteps: ["details"] } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { regionIds: ["1", "999"] } }), res);

      // Assert
      expect(validateRegionsStep).toHaveBeenCalledWith([1, 999]);
      expect(session.addCourt.regionIds).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith(303, "/add-court-regions");
    });
  });

  describe("sub-jurisdictions", () => {
    const { GET, POST } = createCourtSubJurisdictionsHandlers("update", content);

    it("should put the role guard first", () => {
      // Assert
      expect(GET[0]).toBe(roleGuard);
      expect(POST[0]).toBe(roleGuard);
    });

    it("should send the update journey without state to the search", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({}, { body: { subJurisdictionIds: "7" } }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/update-court-search");
    });

    it("should render one group per jurisdiction with pre-filled choices", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: { completedSteps: ["details", "regions", "subJurisdictions"], subJurisdictionIds: [7] } }), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "add-court-sub-jurisdictions/index",
        expect.objectContaining({
          mode: "update",
          groups: [{ jurisdictionId: 4, legend: "Crime", idPrefix: "subJurisdictionIds-4", items: [{ value: "7", text: "Crown Court", checked: true }] }],
          backLink: "/update-court-regions"
        })
      );
    });

    it("should link the error to the first checkbox of the first group", async () => {
      // Arrange
      vi.mocked(validateSubJurisdictionsStep).mockResolvedValue([{ field: "subJurisdictionIds", key: "subJurisdictionsRequired" }]);
      const session = { updateCourt: { completedSteps: ["details", "regions"] } };
      const postRes = buildResponse();
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session), postRes);
      await lastHandler(GET)(buildRequest(session), res);

      // Assert
      expect(postRes.redirect).toHaveBeenCalledWith(303, "/update-court-sub-jurisdictions");
      expect(res.render).toHaveBeenCalledWith(
        "add-court-sub-jurisdictions/index",
        expect.objectContaining({ errors: [{ text: "Select at least one sub-jurisdiction", href: "#subJurisdictionIds-4" }] })
      );
    });

    it("should save the choices and go to the provenance page", async () => {
      // Arrange
      const session = { updateCourt: { completedSteps: ["details", "regions", "subJurisdictions"] } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { subJurisdictionIds: ["7"] } }), res);

      // Assert
      expect(session.updateCourt.subJurisdictionIds).toEqual([7]);
      expect(res.redirect).toHaveBeenCalledWith("/update-court-provenance");
    });
  });
});
