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
const { createCourtProvenanceHandlers } = await import("./provenance-handlers.js");

const content = {
  en: { ...courtMaintenanceEn, pageTitle: "Provenance reference", caption: "Add a court" },
  cy: { ...courtMaintenanceCy, pageTitle: "Cyfeirnod", caption: "Ychwanegu llys" }
};

const REFERENCE_BODY = { addReference: "yes", provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" };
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

  describe("add mode", () => {
    const { GET, POST } = createCourtProvenanceHandlers("add", content);

    it("should put the role guard first", () => {
      // Assert
      expect(GET[0]).toBe(roleGuard);
      expect(POST[0]).toBe(roleGuard);
    });

    it("should render the question with no answer and the radios from the allowed lists", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: { completedSteps: PRIOR_STEPS } }), res);

      // Assert
      expect(getCourtReferences).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({
          mode: "add",
          existingReferences: [],
          data: { addReference: "", provenance: "", provenanceLocationId: "", provenanceLocationType: "" },
          provenanceItems: expect.arrayContaining([expect.objectContaining({ value: "PDDA" })]),
          locationTypeItems: expect.arrayContaining([expect.objectContaining({ value: "NATIONAL" })])
        })
      );
    });

    it("should pre-fill a previous yes answer", async () => {
      // Arrange
      const res = buildResponse();
      const state = {
        completedSteps: [...PRIOR_STEPS, "provenance"],
        addReference: true,
        newReference: { provenance: "SNL", provenanceLocationId: "9", provenanceLocationType: "VENUE" }
      };

      // Act
      await lastHandler(GET)(buildRequest({ addCourt: state }), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({ data: { addReference: "yes", provenance: "SNL", provenanceLocationId: "9", provenanceLocationType: "VENUE" } })
      );
    });

    it("should save a new reference and go to the check page", async () => {
      // Arrange
      const session = { addCourt: { completedSteps: PRIOR_STEPS } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: REFERENCE_BODY }), res);

      // Assert
      expect(validateProvenanceStep).toHaveBeenCalledWith(REFERENCE_BODY, undefined, []);
      expect(session.addCourt.addReference).toBe(true);
      expect(session.addCourt.newReference).toEqual({ provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" });
      expect(session.addCourt.removeReferenceIds).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledWith("/add-court-check");
    });

    it("should discard the reference fields when the answer is no", async () => {
      // Arrange
      const session = { addCourt: { completedSteps: PRIOR_STEPS } } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { ...REFERENCE_BODY, addReference: "no" } }), res);

      // Assert
      expect(session.addCourt.addReference).toBe(false);
      expect(session.addCourt.newReference).toBeNull();
    });

    it("should re-render with an error on each missing field", async () => {
      // Arrange
      vi.mocked(validateProvenanceStep).mockResolvedValue([
        { field: "provenance", key: "provenanceRequired" },
        { field: "provenanceLocationType", key: "provenanceLocationTypeRequired" }
      ]);
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({ addCourt: { completedSteps: PRIOR_STEPS } }, { body: { addReference: "yes", provenanceLocationId: "1" } }), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({
          errors: [
            { text: "Select a provenance", href: "#provenance" },
            { text: "Select a location type", href: "#provenanceLocationType" }
          ],
          data: { addReference: "yes", provenance: "", provenanceLocationId: "1", provenanceLocationType: "" }
        })
      );
    });

    it("should send a skipped step back", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({ addCourt: { completedSteps: ["details"] } }, { body: REFERENCE_BODY }), res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/add-court-regions");
    });
  });

  describe("update mode", () => {
    const { GET, POST } = createCourtProvenanceHandlers("update", content);
    const updateState = () => ({ locationId: 390, completedSteps: PRIOR_STEPS, removeReferenceIds: ["ref-2"] });

    it("should show the court's references with their remove state", async () => {
      // Arrange
      const res = buildResponse();

      // Act
      await lastHandler(GET)(buildRequest({ updateCourt: updateState() }), res);

      // Assert
      expect(getCourtReferences).toHaveBeenCalledWith(390);
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({
          existingReferences: [
            expect.objectContaining({
              locationReferenceId: "ref-1",
              provenanceName: "SNL",
              locationTypeName: "Venue",
              isRemoved: false,
              removeLabel: "Remove SNL reference 1"
            }),
            expect.objectContaining({ locationReferenceId: "ref-2", isRemoved: true, removeLabel: "Remove PDDA reference 2" })
          ]
        })
      );
    });

    it("should keep only the court's own references in the removal list", async () => {
      // Arrange
      const session = { updateCourt: updateState() } as Record<string, any>;
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest(session, { body: { addReference: "no", removeReferenceIds: ["ref-1", "another-court"] } }), res);

      // Assert
      expect(validateProvenanceStep).toHaveBeenCalledWith(expect.objectContaining({ addReference: "no" }), 390, ["ref-1"]);
      expect(session.updateCourt.removeReferenceIds).toEqual(["ref-1"]);
      expect(res.redirect).toHaveBeenCalledWith("/update-court-check");
    });

    it("should render the reference clash linked to the provenance location ID", async () => {
      // Arrange
      vi.mocked(validateProvenanceStep).mockResolvedValue([{ field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff Court" } }]);
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({ updateCourt: updateState() }, { body: REFERENCE_BODY }), res);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "add-court-provenance/index",
        expect.objectContaining({ errors: [{ text: "This provenance reference is already used by Cardiff Court", href: "#provenanceLocationId" }] })
      );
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

    it("should render court not found on POST when the court has gone", async () => {
      // Arrange
      vi.mocked(getCourtReferences).mockResolvedValue(null);
      const res = buildResponse();

      // Act
      await lastHandler(POST)(buildRequest({ updateCourt: updateState() }, { body: REFERENCE_BODY }), res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(validateProvenanceStep).not.toHaveBeenCalled();
    });
  });
});
