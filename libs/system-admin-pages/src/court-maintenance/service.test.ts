import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourtJourneyState } from "./journey.js";
import { cy } from "./locales/cy.js";
import { en } from "./locales/en.js";
import { buildErrorSummary } from "./view-models.js";

vi.mock("./queries.js", () => ({
  createCourtRecord: vi.fn(),
  findCourtForUpdate: vi.fn(),
  findExistingRegionIds: vi.fn(),
  findExistingSubJurisdictionIds: vi.fn(),
  findHighestLocationId: vi.fn(),
  findLocationById: vi.fn(),
  findLocationByNameInsensitive: vi.fn(),
  findLocationByWelshNameInsensitive: vi.fn(),
  findLocationReference: vi.fn(),
  updateCourtRecord: vi.fn()
}));

const queries = await import("./queries.js");
const {
  createCourt,
  getCourtReferences,
  getHighestLocationId,
  loadCourtForUpdate,
  updateCourt,
  validateCourt,
  validateCourtDetailsStep,
  validateProvenanceStep,
  validateRegionsStep,
  validateSubJurisdictionsStep
} = await import("./service.js");

const DETAILS = { locationIdInput: "390", name: "Newport Court", welshName: "Llys Casnewydd", email: "", contactNo: "" };
const REFERENCE = { provenance: "SNL", provenanceLocationId: "123", provenanceLocationType: "VENUE" };

const ADD_STATE: CourtJourneyState = {
  locationId: 390,
  locationIdInput: "390",
  name: "Newport Court",
  welshName: "Llys Casnewydd",
  email: "",
  contactNo: "",
  regionIds: [1],
  subJurisdictionIds: [5],
  newReferences: [REFERENCE],
  completedSteps: ["details", "regions", "subJurisdictions", "provenance"]
};

const UPDATE_STATE: CourtJourneyState = { ...ADD_STATE, locationIdInput: undefined, newReferences: [], removeReferenceIds: [] };
const OTHER_REFERENCE = { provenance: "PDDA", provenanceLocationId: "456", provenanceLocationType: "REGION" };

const COURT_ROW = {
  locationId: 390,
  name: "Newport Court",
  welshName: "Llys Casnewydd",
  email: null,
  contactNo: "0123",
  locationRegions: [{ regionId: 1 }],
  locationSubJurisdictions: [{ subJurisdictionId: 5 }],
  locationReferences: [{ locationReferenceId: "ref-1", ...REFERENCE }]
};

function givenNoClashes() {
  vi.mocked(queries.findLocationById).mockResolvedValue(null);
  vi.mocked(queries.findLocationByNameInsensitive).mockResolvedValue(null);
  vi.mocked(queries.findLocationByWelshNameInsensitive).mockResolvedValue(null);
  vi.mocked(queries.findExistingRegionIds).mockImplementation(async (ids) => ids);
  vi.mocked(queries.findExistingSubJurisdictionIds).mockImplementation(async (ids) => ids);
  vi.mocked(queries.findLocationReference).mockResolvedValue(null);
}

function givenCourtExists() {
  vi.mocked(queries.findLocationById).mockResolvedValue({ locationId: 390, name: "Newport Court", welshName: "Llys Casnewydd" });
}

describe("court maintenance service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    givenNoClashes();
  });

  describe("getHighestLocationId", () => {
    it("should return the highest ID in use", async () => {
      // Arrange
      vi.mocked(queries.findHighestLocationId).mockResolvedValue(389);

      // Act & Assert
      expect(await getHighestLocationId()).toBe(389);
    });
  });

  describe("getCourtReferences", () => {
    it("should return the court's references or null when it is gone", async () => {
      // Arrange
      vi.mocked(queries.findCourtForUpdate).mockResolvedValueOnce(COURT_ROW).mockResolvedValueOnce(null);

      // Act
      const found = await getCourtReferences(390);
      const missing = await getCourtReferences(390);

      // Assert
      expect(found).toEqual(COURT_ROW.locationReferences);
      expect(missing).toBeNull();
    });
  });

  describe("validateCourtDetailsStep", () => {
    it("should accept details that clash with nothing", async () => {
      // Act & Assert
      expect(await validateCourtDetailsStep(DETAILS, "add")).toEqual([]);
    });

    it("should report the court already using the ID", async () => {
      // Arrange
      vi.mocked(queries.findLocationById).mockResolvedValue({ locationId: 390, name: "Cardiff Court", welshName: "Llys Caerdydd" });

      // Act
      const errors = await validateCourtDetailsStep(DETAILS, "add");

      // Assert
      expect(errors).toEqual([{ field: "locationId", key: "locationIdInUse", params: { locationId: 390, courtName: "Cardiff Court" } }]);
    });

    it("should not look up an invalid ID", async () => {
      // Act
      const errors = await validateCourtDetailsStep({ ...DETAILS, locationIdInput: "abc" }, "add");

      // Assert
      expect(errors).toEqual([{ field: "locationId", key: "locationIdNotWholeNumber" }]);
      expect(queries.findLocationById).not.toHaveBeenCalled();
    });

    it("should report names used by another court", async () => {
      // Arrange
      vi.mocked(queries.findLocationByNameInsensitive).mockResolvedValue({ locationId: 1, name: "NEWPORT COURT" });
      vi.mocked(queries.findLocationByWelshNameInsensitive).mockResolvedValue({ locationId: 1, welshName: "LLYS CASNEWYDD" });

      // Act
      const errors = await validateCourtDetailsStep(DETAILS, "add");

      // Assert
      expect(errors).toEqual([
        { field: "name", key: "nameInUse" },
        { field: "welshName", key: "welshNameInUse" }
      ]);
      expect(queries.findLocationByNameInsensitive).toHaveBeenCalledWith("Newport Court", undefined);
    });

    it("should exclude the court's own ID in update mode", async () => {
      // Arrange
      givenCourtExists();

      // Act
      const errors = await validateCourtDetailsStep({ ...DETAILS, locationIdInput: "" }, "update", 390);

      // Assert
      expect(errors).toEqual([]);
      expect(queries.findLocationByNameInsensitive).toHaveBeenCalledWith("Newport Court", 390);
      expect(queries.findLocationByWelshNameInsensitive).toHaveBeenCalledWith("Llys Casnewydd", 390);
    });

    it("should report the court as not found when it has been deleted", async () => {
      // Act
      const errors = await validateCourtDetailsStep(DETAILS, "update", 390);

      // Assert
      expect(errors).toEqual([{ field: "court", key: "courtNotFound" }]);
    });

    it("should skip the name lookup when the name already failed validation", async () => {
      // Act
      await validateCourtDetailsStep({ ...DETAILS, name: "" }, "add");

      // Assert
      expect(queries.findLocationByNameInsensitive).not.toHaveBeenCalled();
    });
  });

  describe("validateRegionsStep", () => {
    it("should reject a region that does not exist", async () => {
      // Arrange
      vi.mocked(queries.findExistingRegionIds).mockResolvedValue([1]);

      // Act
      const errors = await validateRegionsStep([1, 99]);

      // Assert
      expect(errors).toEqual([{ field: "regionIds", key: "regionUnknown" }]);
    });

    it("should not query for non-numeric IDs", async () => {
      // Act
      const errors = await validateRegionsStep([Number.NaN]);

      // Assert
      expect(errors).toEqual([{ field: "regionIds", key: "regionUnknown" }]);
      expect(queries.findExistingRegionIds).toHaveBeenCalledWith([]);
    });
  });

  describe("validateSubJurisdictionsStep", () => {
    it("should reject a sub-jurisdiction that does not exist", async () => {
      // Arrange
      vi.mocked(queries.findExistingSubJurisdictionIds).mockResolvedValue([]);

      // Act
      const errors = await validateSubJurisdictionsStep([5]);

      // Assert
      expect(errors).toEqual([{ field: "subJurisdictionIds", key: "subJurisdictionUnknown" }]);
    });
  });

  describe("validateProvenanceStep", () => {
    it("should accept a reference nobody holds", async () => {
      // Act
      const errors = await validateProvenanceStep(REFERENCE, 390);

      // Assert
      expect(errors).toEqual([]);
      expect(queries.findLocationReference).toHaveBeenCalledWith("SNL", "123");
    });

    it("should report a reference already added in this journey without a database check", async () => {
      // Act
      const errors = await validateProvenanceStep({ ...REFERENCE, provenanceLocationType: "REGION" }, 390, [], [OTHER_REFERENCE, REFERENCE]);

      // Assert
      expect(errors).toEqual([{ field: "provenanceLocationId", key: "referenceAlreadyAdded" }]);
      expect(queries.findLocationReference).not.toHaveBeenCalled();
    });

    it("should accept a reference with the same ID as a staged one but a different provenance", async () => {
      // Act
      const errors = await validateProvenanceStep({ ...REFERENCE, provenance: "PDDA" }, 390, [], [REFERENCE]);

      // Assert
      expect(errors).toEqual([]);
    });

    it("should report a reference held by another court", async () => {
      // Arrange
      vi.mocked(queries.findLocationReference).mockResolvedValue({ locationReferenceId: "x", locationId: 7, location: { name: "Cardiff Court" } });

      // Act
      const errors = await validateProvenanceStep(REFERENCE, 390);

      // Assert
      expect(errors).toEqual([{ field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff Court" } }]);
    });

    it("should report a reference the court already has and is not removing", async () => {
      // Arrange
      vi.mocked(queries.findLocationReference).mockResolvedValue({ locationReferenceId: "ref-1", locationId: 390, location: { name: "Newport Court" } });

      // Act
      const kept = await validateProvenanceStep(REFERENCE, 390, []);
      const removed = await validateProvenanceStep(REFERENCE, 390, ["ref-1"]);

      // Assert
      expect(kept).toEqual([{ field: "provenanceLocationId", key: "referenceAlreadyOnCourt" }]);
      expect(removed).toEqual([]);
    });

    it("should return the pure errors without a database check", async () => {
      // Act
      const errors = await validateProvenanceStep({ provenance: "", provenanceLocationId: "1", provenanceLocationType: "VENUE" });

      // Assert
      expect(errors).toEqual([{ field: "provenance", key: "provenanceRequired" }]);
      expect(queries.findLocationReference).not.toHaveBeenCalled();
    });
  });

  describe("validateCourt", () => {
    it("should run every rule and combine the errors", async () => {
      // Arrange
      vi.mocked(queries.findLocationByNameInsensitive).mockResolvedValue({ locationId: 1, name: "Newport Court" });
      vi.mocked(queries.findExistingRegionIds).mockResolvedValue([]);
      vi.mocked(queries.findLocationReference).mockResolvedValue({ locationReferenceId: "x", locationId: 7, location: { name: "Cardiff Court" } });

      // Act
      const errors = await validateCourt(ADD_STATE, "add");

      // Assert
      expect(errors.map((error) => error.key)).toEqual(["nameInUse", "regionUnknown", "referenceInUse"]);
    });

    it("should require at least one reference for a new court", async () => {
      // Act
      const errors = await validateCourt({ ...ADD_STATE, newReferences: [] }, "add");

      // Assert
      expect(errors).toEqual([{ field: "provenance", key: "provenanceRequired" }]);
      expect(queries.findLocationReference).not.toHaveBeenCalled();
    });

    it("should not require a new reference when updating a court", async () => {
      // Arrange
      givenCourtExists();

      // Act
      const errors = await validateCourt(UPDATE_STATE, "update");

      // Assert
      expect(errors).toEqual([]);
    });

    it("should validate every new reference, each against the ones added before it", async () => {
      // Arrange
      givenCourtExists();
      vi.mocked(queries.findLocationReference)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ locationReferenceId: "x", locationId: 7, location: { name: "Cardiff Court" } });

      // Act
      const errors = await validateCourt(
        { ...UPDATE_STATE, newReferences: [REFERENCE, OTHER_REFERENCE, { ...REFERENCE, provenanceLocationType: "NATIONAL" }] },
        "update"
      );

      // Assert
      expect(errors).toEqual([
        { field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff Court" } },
        { field: "provenanceLocationId", key: "referenceAlreadyAdded" }
      ]);
      expect(queries.findLocationReference).toHaveBeenCalledTimes(2);
      expect(queries.findLocationReference).toHaveBeenNthCalledWith(1, "SNL", "123");
      expect(queries.findLocationReference).toHaveBeenNthCalledWith(2, "PDDA", "456");
    });

    it("should stop at court not found in update mode", async () => {
      // Act
      const errors = await validateCourt(UPDATE_STATE, "update");

      // Assert
      expect(errors).toEqual([{ field: "court", key: "courtNotFound" }]);
      expect(queries.findExistingRegionIds).not.toHaveBeenCalled();
    });
  });

  describe("createCourt", () => {
    it("should save the court with its reference", async () => {
      // Act
      const outcome = await createCourt(ADD_STATE);

      // Assert
      expect(outcome).toEqual({ ok: true, result: { mode: "add", locationId: 390, name: "Newport Court", welshName: "Llys Casnewydd", hasReference: true } });
      expect(queries.createCourtRecord).toHaveBeenCalledWith({
        locationId: 390,
        name: "Newport Court",
        welshName: "Llys Casnewydd",
        email: "",
        contactNo: "",
        regionIds: [1],
        subJurisdictionIds: [5],
        newReferences: [REFERENCE]
      });
    });

    it("should save every new reference", async () => {
      // Act
      const outcome = await createCourt({ ...ADD_STATE, newReferences: [REFERENCE, OTHER_REFERENCE] });

      // Assert
      expect(outcome).toMatchObject({ ok: true, result: { hasReference: true } });
      expect(queries.createCourtRecord).toHaveBeenCalledWith(expect.objectContaining({ newReferences: [REFERENCE, OTHER_REFERENCE] }));
    });

    it("should write nothing when validation fails", async () => {
      // Arrange
      vi.mocked(queries.findLocationById).mockResolvedValue({ locationId: 390, name: "Cardiff Court", welshName: "Llys Caerdydd" });

      // Act
      const outcome = await createCourt(ADD_STATE);

      // Assert
      expect(outcome).toMatchObject({ ok: false, errors: [{ key: "locationIdInUse" }] });
      expect(queries.createCourtRecord).not.toHaveBeenCalled();
    });

    it("should map a unique clash in the transaction to a field error", async () => {
      // Arrange
      vi.mocked(queries.createCourtRecord).mockRejectedValue({
        code: "P2002",
        meta: { modelName: "Location", driverAdapterError: { cause: { constraint: { fields: ["name"] } } } }
      });

      // Act
      const outcome = await createCourt(ADD_STATE);

      // Assert
      expect(outcome).toEqual({ ok: false, errors: [{ field: "name", key: "nameInUse" }] });
    });

    it("should re-validate after a location ID clash so the error names the court that won the race", async () => {
      // Arrange
      vi.mocked(queries.createCourtRecord).mockRejectedValue({
        code: "P2002",
        meta: { modelName: "Location", driverAdapterError: { cause: { constraint: { fields: ["location_id"] } } } }
      });
      vi.mocked(queries.findLocationById)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ locationId: 390, name: "Cardiff Court", welshName: "Llys Caerdydd" });

      // Act
      const outcome = await createCourt(ADD_STATE);

      // Assert
      expect(outcome).toEqual({
        ok: false,
        errors: [{ field: "locationId", key: "locationIdInUse", params: { locationId: 390, courtName: "Cardiff Court" } }]
      });
      const { errorList } = buildErrorSummary(outcome.ok ? [] : outcome.errors, en);
      expect(errorList).toEqual([{ text: "Location ID 390 is already used by Cardiff Court", href: "#locationId" }]);
    });

    it("should fall back to the mapped error, without undefined in its text, when re-validation finds no clash", async () => {
      // Arrange
      vi.mocked(queries.createCourtRecord).mockRejectedValue({
        code: "P2002",
        meta: { modelName: "Location", driverAdapterError: { cause: { constraint: { fields: ["location_id"] } } } }
      });

      // Act
      const outcome = await createCourt(ADD_STATE);

      // Assert
      expect(outcome).toEqual({ ok: false, errors: [{ field: "locationId", key: "locationIdInUse" }] });
      const errors = outcome.ok ? [] : outcome.errors;
      for (const t of [en, cy]) {
        const [message] = buildErrorSummary(errors, t).errorList;
        expect(message.text).not.toContain("undefined");
        expect(message.href).toBe("#locationId");
      }
      expect(buildErrorSummary(errors, en).errorList[0].text).toBe("This location ID is already used by another court or tribunal");
    });

    it("should report a clash when another court already holds the location ID", async () => {
      // Arrange
      vi.mocked(queries.findLocationById).mockResolvedValue({ locationId: 390, name: "Newport Court", welshName: "Llys Arall" });

      // Act
      const outcome = await createCourt(ADD_STATE);

      // Assert
      expect(outcome).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.objectContaining({ key: "locationIdInUse" })]) });
      expect(queries.createCourtRecord).not.toHaveBeenCalled();
    });

    it("should map a deleted region in the transaction to a field error", async () => {
      // Arrange
      vi.mocked(queries.createCourtRecord).mockRejectedValue({ code: "P2003", meta: { field_name: "location_region_region_id_fkey" } });

      // Act
      const outcome = await createCourt(ADD_STATE);

      // Assert
      expect(outcome).toEqual({ ok: false, errors: [{ field: "regionIds", key: "regionUnknown" }] });
    });

    it("should rethrow any other error", async () => {
      // Arrange
      vi.mocked(queries.createCourtRecord).mockRejectedValue(new Error("connection lost"));

      // Act & Assert
      await expect(createCourt(ADD_STATE)).rejects.toThrow("connection lost");
    });
  });

  describe("updateCourt", () => {
    beforeEach(() => {
      givenCourtExists();
    });

    it("should save the changes and report whether references remain", async () => {
      // Arrange
      vi.mocked(queries.updateCourtRecord).mockResolvedValue(0);

      // Act
      const outcome = await updateCourt({ ...UPDATE_STATE, removeReferenceIds: ["ref-1"] });

      // Assert
      expect(outcome).toEqual({
        ok: true,
        result: { mode: "update", locationId: 390, name: "Newport Court", welshName: "Llys Casnewydd", hasReference: false }
      });
      expect(queries.updateCourtRecord).toHaveBeenCalledWith(expect.objectContaining({ locationId: 390, removeReferenceIds: ["ref-1"] }));
    });

    it("should report a reference when one remains", async () => {
      // Arrange
      vi.mocked(queries.updateCourtRecord).mockResolvedValue(1);

      // Act
      const outcome = await updateCourt(UPDATE_STATE);

      // Assert
      expect(outcome).toMatchObject({ ok: true, result: { hasReference: true } });
    });

    it("should map P2025 to court not found", async () => {
      // Arrange
      vi.mocked(queries.updateCourtRecord).mockRejectedValue({ code: "P2025" });

      // Act
      const outcome = await updateCourt(UPDATE_STATE);

      // Assert
      expect(outcome).toEqual({ ok: false, errors: [{ field: "court", key: "courtNotFound" }] });
    });

    it("should map a reference clash in the transaction to a field error", async () => {
      // Arrange
      vi.mocked(queries.updateCourtRecord).mockRejectedValue({
        code: "P2002",
        meta: { modelName: "LocationReference", driverAdapterError: { cause: { constraint: { fields: ["provenance", "provenance_location_id"] } } } }
      });

      // Act
      const outcome = await updateCourt({ ...UPDATE_STATE, newReferences: [REFERENCE] });

      // Assert
      expect(outcome).toEqual({ ok: false, errors: [{ field: "provenanceLocationId", key: "referenceInUse" }] });
    });

    it("should re-validate after a reference clash so the error names the court holding it", async () => {
      // Arrange
      vi.mocked(queries.updateCourtRecord).mockRejectedValue({
        code: "P2002",
        meta: { modelName: "LocationReference", driverAdapterError: { cause: { constraint: { fields: ["provenance", "provenance_location_id"] } } } }
      });
      vi.mocked(queries.findLocationReference)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ locationReferenceId: "x", locationId: 7, location: { name: "Cardiff Court" } });

      // Act
      const outcome = await updateCourt({ ...UPDATE_STATE, newReferences: [REFERENCE] });

      // Assert
      expect(outcome).toEqual({
        ok: false,
        errors: [{ field: "provenanceLocationId", key: "referenceInUse", params: { courtName: "Cardiff Court" } }]
      });
      for (const t of [en, cy]) {
        const [message] = buildErrorSummary(outcome.ok ? [] : outcome.errors, t).errorList;
        expect(message.text).toContain("Cardiff Court");
        expect(message.text).not.toContain("undefined");
      }
    });

    it("should render the fallback reference clash without undefined", async () => {
      // Arrange
      vi.mocked(queries.updateCourtRecord).mockRejectedValue({
        code: "P2002",
        meta: { modelName: "LocationReference", driverAdapterError: { cause: { constraint: { fields: ["provenance", "provenance_location_id"] } } } }
      });

      // Act
      const outcome = await updateCourt({ ...UPDATE_STATE, newReferences: [REFERENCE] });

      // Assert
      const [message] = buildErrorSummary(outcome.ok ? [] : outcome.errors, en).errorList;
      expect(message).toEqual({ text: "This provenance reference is already used by another court or tribunal", href: "#provenanceLocationId" });
    });

    it("should rethrow any other error", async () => {
      // Arrange
      vi.mocked(queries.updateCourtRecord).mockRejectedValue(new Error("boom"));

      // Act & Assert
      await expect(updateCourt(UPDATE_STATE)).rejects.toThrow("boom");
    });
  });

  describe("loadCourtForUpdate", () => {
    it("should map the court to a pre-filled journey state", async () => {
      // Arrange
      vi.mocked(queries.findCourtForUpdate).mockResolvedValue(COURT_ROW);

      // Act
      const state = await loadCourtForUpdate(390);

      // Assert
      expect(state).toEqual({
        locationId: 390,
        originalName: "Newport Court",
        name: "Newport Court",
        welshName: "Llys Casnewydd",
        email: "",
        contactNo: "0123",
        regionIds: [1],
        subJurisdictionIds: [5],
        removeReferenceIds: [],
        completedSteps: ["details", "regions", "subJurisdictions"],
        pendingErrors: undefined
      });
    });

    it("should return null when the court does not exist", async () => {
      // Arrange
      vi.mocked(queries.findCourtForUpdate).mockResolvedValue(null);

      // Act & Assert
      expect(await loadCourtForUpdate(1)).toBeNull();
    });
  });
});
