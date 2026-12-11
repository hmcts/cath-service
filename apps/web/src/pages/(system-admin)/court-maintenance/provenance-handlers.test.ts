import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { roleGuard } = vi.hoisted(() => ({ roleGuard: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()) }));

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => roleGuard),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/system-admin-pages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/system-admin-pages")>();
  return { ...actual, getCourtReferences: vi.fn(), validateProvenanceStep: vi.fn() };
});

const { courtMaintenanceCy, courtMaintenanceEn, getCourtReferences, validateProvenanceStep } = await import("@hmcts/system-admin-pages");
const { createCourtProvenanceFormHandlers, createCourtProvenanceListHandlers } = await import("./provenance-handlers.js");

const content = {
  en: { ...courtMaintenanceEn, pageTitle: "Provenance reference" },
  cy: { ...courtMaintenanceCy, pageTitle: "Cyfeirnod" }
};

const REFERENCE = { provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" };
const STAGED = { provenance: "PDDA", provenanceLocationId: "77", provenanceLocationType: "NATIONAL" };
const EXISTING = [
  { locationReferenceId: "ref-1", provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: "VENUE" },
  { locationReferenceId: "ref-2", provenance: "PDDA", provenanceLocationId: "2", provenanceLocationType: "REGION" }
];
const PRIOR_STEPS = ["details", "regions", "subJurisdictions"];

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

describe("court provenance handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(validateProvenanceStep).mockResolvedValue([]);
    vi.mocked(getCourtReferences).mockResolvedValue(EXISTING);
  });

  describe("add journey form", () => {
    const { GET, POST } = createCourtProvenanceFormHandlers("add", content);

    it("should put the role guard first", () => {
      // Assert
      expect(GET[0]).toBe(roleGuard);
      expect(POST[0]).toBe(roleGuard);
    });

    it("should render empty reference fields from the allowed lists without loading references", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: { completedSteps: PRIOR_STEPS } }), res);

      // Assert
      expect(getCourtReferences).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({
          data: { provenance: "", provenanceLocationId: "", provenanceLocationType: "" },
          provenanceItems: expect.arrayContaining([expect.objectContaining({ value: "PDDA" })]),
          locationTypeItems: expect.arrayContaining([expect.objectContaining({ value: "NATIONAL" })]),
          backLink: "/add-court-sub-jurisdictions"
        })
      );
    });

    it("should pre-fill the saved reference", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: { completedSteps: [...PRIOR_STEPS, "provenance"], newReferences: [REFERENCE] } }), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith("add-court-provenance/index", expect.objectContaining({ data: REFERENCE }));
    });

    it("should save the reference as the court's only reference and go to the check page", async () => {
      // Arrange
      const session = { addCourt: { completedSteps: PRIOR_STEPS, newReferences: [STAGED] } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { ...REFERENCE, addReference: "no" } }), res);

      // Assert
      expect(validateProvenanceStep).toHaveBeenCalledWith(REFERENCE);
      expect(session.addCourt.newReferences).toEqual([REFERENCE]);
      expect(session.addCourt.completedSteps).toContain("provenance");
      expect(session.addCourt.removeReferenceIds).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith("/add-court-check");
    });

    it("should redirect back and then show an error on each missing field", async () => {
      // Arrange
      vi.mocked(validateProvenanceStep).mockResolvedValue([
        { field: "provenance", key: "provenanceRequired" },
        { field: "provenanceLocationType", key: "provenanceLocationTypeRequired" }
      ]);
      const session = { addCourt: { completedSteps: PRIOR_STEPS } } as Record<string, any>;
      const postRes = buildResponse();
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { provenanceLocationId: "1" } }), postRes);
      await lastHandler(GET)(buildRequest(session), res);

      // Assert
      expect(postRes.render).not.toHaveBeenCalled();
      expect(postRes.redirect).toHaveBeenCalledWith(303, "/add-court-provenance");
      expect(session.addCourt.newReferences).toBeUndefined();
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({
          errors: [
            { text: "Select a provenance", href: "#provenance" },
            { text: "Select a location type", href: "#provenanceLocationType" }
          ],
          data: { provenance: "", provenanceLocationId: "1", provenanceLocationType: "" }
        })
      );
    });

    it("should send a skipped step back", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({ addCourt: { completedSteps: ["details"] } }, { body: REFERENCE }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-regions");
      expect(validateProvenanceStep).not.toHaveBeenCalled();
    });
  });

  describe("update journey add another form", () => {
    const { GET, POST } = createCourtProvenanceFormHandlers("update", content);
    const updateState = () => ({ locationId: 390, completedSteps: PRIOR_STEPS, removeReferenceIds: ["ref-2"], newReferences: [STAGED] });

    it("should render empty fields with a back link to the list, keeping the change flag", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: updateState() }, { query: { change: "true" } } as Partial<Request>), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({
          data: { provenance: "", provenanceLocationId: "", provenanceLocationType: "" },
          backLink: "/update-court-provenance?change=true"
        })
      );
    });

    it("should add the reference to the ones already added and go back to the list without completing the step", async () => {
      // Arrange
      const session = { updateCourt: updateState() } as Record<string, any>;
      const res = buildResponse("cy");

      // Act
      await lastHandler(POST)(buildRequest(session, { body: REFERENCE }), res);

      // Assert
      expect(validateProvenanceStep).toHaveBeenCalledWith(REFERENCE, 390, ["ref-2"], [STAGED]);
      expect(session.updateCourt.newReferences).toEqual([STAGED, REFERENCE]);
      expect(session.updateCourt.completedSteps).toEqual(PRIOR_STEPS);
      expect(res.redirect).toHaveBeenCalledWith("/update-court-provenance?lng=cy");
    });

    it("should redirect back with the clash and keep what was typed", async () => {
      // Arrange
      vi.mocked(validateProvenanceStep).mockResolvedValue([{ field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff Court" } }]);
      const session = { updateCourt: updateState() } as Record<string, any>;
      const postRes = buildResponse();
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: REFERENCE }), postRes);
      await lastHandler(GET)(buildRequest(session), res);

      // Assert
      expect(postRes.redirect).toHaveBeenCalledWith(303, "/update-court-add-provenance");
      expect(session.updateCourt.newReferences).toEqual([STAGED]);
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({
          errors: [{ text: "This provenance reference is already used by Cardiff Court", href: "#provenanceLocationId" }],
          data: REFERENCE
        })
      );
    });

    it("should render court not found when the court has gone", async () => {
      // Arrange
      vi.mocked(getCourtReferences).mockResolvedValue(null);
      const session = { updateCourt: updateState() } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: REFERENCE }), res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(validateProvenanceStep).not.toHaveBeenCalled();
    });
  });

  describe("update journey list", () => {
    const { GET, POST } = createCourtProvenanceListHandlers(content);
    const updateState = () => ({ locationId: 390, completedSteps: PRIOR_STEPS, removeReferenceIds: ["ref-2"], newReferences: [STAGED] });

    it("should put the role guard first", () => {
      // Assert
      expect(GET[0]).toBe(roleGuard);
      expect(POST[0]).toBe(roleGuard);
    });

    it("should list the court's references not yet removed, then the added ones, each with its Remove action", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: updateState() }), res);

      // Assert
      expect(getCourtReferences).toHaveBeenCalledWith(390);
      expect(res.render).toHaveBeenCalledWith(
        "update-court-provenance/index",
        expect.objectContaining({
          references: [
            {
              provenanceName: "SNL",
              provenanceLocationId: "1",
              locationTypeName: "Venue",
              removeHiddenText: "SNL reference 1",
              removeAction: "remove-reference",
              removeField: "locationReferenceId",
              removeValue: "ref-1"
            },
            expect.objectContaining({
              provenanceName: "PDDA",
              provenanceLocationId: "77",
              removeAction: "remove-new-reference",
              removeField: "newReferenceIndex",
              removeValue: "0"
            })
          ],
          addAnotherHref: "/update-court-add-provenance",
          errors: undefined
        })
      );
    });

    it("should link errors sent back from the check page to the references", async () => {
      // Arrange
      const state = { ...updateState(), pendingErrors: [{ field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff Court" } }] };
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: state }, { query: { change: "true" } } as Partial<Request>), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "update-court-provenance/index",
        expect.objectContaining({
          errors: [{ text: "This provenance reference is already used by Cardiff Court", href: "#provenance-references" }],
          addAnotherHref: "/update-court-add-provenance?change=true"
        })
      );
    });

    it("should stage the removal of one of the court's references without saving the step or auditing", async () => {
      // Arrange
      const session = { updateCourt: updateState() } as Record<string, any>;
      const req = buildRequest(session, { body: { action: "remove-reference", locationReferenceId: "ref-1", change: "true" } });
      const res = buildResponse("cy");

      // Act
      await lastHandler(POST)(req, res);

      // Assert
      expect(session.updateCourt.removeReferenceIds).toEqual(["ref-2", "ref-1"]);
      expect(session.updateCourt.newReferences).toEqual([STAGED]);
      expect(session.updateCourt.completedSteps).toEqual(PRIOR_STEPS);
      expect((req as Request & { auditMetadata?: unknown }).auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith(303, "/update-court-provenance?change=true&lng=cy");
    });

    it("should ignore a removal of a reference that belongs to another court", async () => {
      // Arrange
      const session = { updateCourt: updateState() } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { action: "remove-reference", locationReferenceId: "another-court" } }), res);

      // Assert
      expect(session.updateCourt.removeReferenceIds).toEqual(["ref-2"]);
      expect(res.redirect).toHaveBeenCalledWith(303, "/update-court-provenance");
    });

    it("should drop an added reference by its position", async () => {
      // Arrange
      const session = { updateCourt: { ...updateState(), newReferences: [STAGED, REFERENCE] } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { action: "remove-new-reference", newReferenceIndex: "0" } }), res);

      // Assert
      expect(session.updateCourt.newReferences).toEqual([REFERENCE]);
      expect(session.updateCourt.removeReferenceIds).toEqual(["ref-2"]);
      expect(res.redirect).toHaveBeenCalledWith(303, "/update-court-provenance");
    });

    it.each(["", "abc", "5"])("should drop nothing when the posted position is %j", async (newReferenceIndex) => {
      // Arrange
      const session = { updateCourt: updateState() } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { action: "remove-new-reference", newReferenceIndex } }), res);

      // Assert
      expect(session.updateCourt.newReferences).toEqual([STAGED]);
    });

    it("should complete the step with the court's own staged removals and go to the check page on Continue", async () => {
      // Arrange
      const session = { updateCourt: { ...updateState(), removeReferenceIds: ["ref-2", "another-court"] } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { removeReferenceIds: ["ref-1"] } }), res);

      // Assert
      expect(validateProvenanceStep).not.toHaveBeenCalled();
      expect(session.updateCourt.removeReferenceIds).toEqual(["ref-2"]);
      expect(session.updateCourt.newReferences).toEqual([STAGED]);
      expect(session.updateCourt.completedSteps).toContain("provenance");
      expect(res.redirect).toHaveBeenCalledWith("/update-court-check");
    });

    it("should render court not found when the court has gone", async () => {
      // Arrange
      vi.mocked(getCourtReferences).mockResolvedValue(null);
      const session = { updateCourt: updateState() } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest(session), res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("update-court-search/court-not-found", expect.anything());
      expect(session.updateCourt).toBeUndefined();
    });

    it("should send a deep link without journey state to the search", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({}), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/update-court-search");
    });
  });
});
