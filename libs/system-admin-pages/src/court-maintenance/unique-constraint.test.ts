import { describe, expect, it } from "vitest";
import { isRecordNotFoundError, mapForeignKeyConstraintError, mapUniqueConstraintError } from "./unique-constraint.js";

function adapterError(modelName: string, fields: string[]) {
  return { code: "P2002", meta: { modelName, driverAdapterError: { cause: { constraint: { fields } } } } };
}

describe("court unique constraint mapping", () => {
  describe("mapUniqueConstraintError", () => {
    it.each([
      ["Location", ["location_id"], { field: "locationId", key: "locationIdInUse" }],
      ["Location", ["name"], { field: "name", key: "nameInUse" }],
      ["Location", ["welsh_name"], { field: "welshName", key: "welshNameInUse" }],
      ["LocationReference", ["provenance", "provenance_location_id"], { field: "provenanceLocationId", key: "referenceInUse" }],
      ["Location", ["provenance", "provenance_location_id"], { field: "provenanceLocationId", key: "referenceInUse" }]
    ])("should map the adapter columns on %s %j", (modelName, fields, expected) => {
      // Act
      const result = mapUniqueConstraintError(adapterError(modelName, fields));

      // Assert
      expect(result).toEqual(expected);
    });

    it.each([
      ["location_pkey", { field: "locationId", key: "locationIdInUse" }],
      ["location_name_key", { field: "name", key: "nameInUse" }],
      ["location_welsh_name_key", { field: "welshName", key: "welshNameInUse" }],
      ["location_reference_provenance_provenance_location_id_key", { field: "provenanceLocationId", key: "referenceInUse" }]
    ])("should map the constraint name %s in target", (target, expected) => {
      // Act
      const asString = mapUniqueConstraintError({ code: "P2002", meta: { target } });
      const asArray = mapUniqueConstraintError({ code: "P2002", meta: { target: [target] } });

      // Assert
      expect(asString).toEqual(expected);
      expect(asArray).toEqual(expected);
    });

    it("should map the native column target", () => {
      // Act
      const result = mapUniqueConstraintError({ code: "P2002", meta: { modelName: "Location", target: ["welsh_name"] } });

      // Assert
      expect(result).toEqual({ field: "welshName", key: "welshNameInUse" });
    });

    it("should map an unknown constraint to a save failure", () => {
      // Act
      const result = mapUniqueConstraintError(adapterError("LocationRegion", ["location_id", "region_id"]));

      // Assert
      expect(result).toEqual({ field: "save", key: "saveFailed" });
    });

    it("should ignore errors that are not unique clashes", () => {
      // Act & Assert
      expect(mapUniqueConstraintError(new Error("boom"))).toBeNull();
      expect(mapUniqueConstraintError({ code: "P2025" })).toBeNull();
      expect(mapUniqueConstraintError(null)).toBeNull();
    });
  });

  describe("mapForeignKeyConstraintError", () => {
    it("should map a missing sub-jurisdiction", () => {
      // Act
      const result = mapForeignKeyConstraintError({
        code: "P2003",
        meta: { driverAdapterError: { cause: { constraint: { index: "location_sub_jurisdiction_sub_jurisdiction_id_fkey" } } } }
      });

      // Assert
      expect(result).toEqual({ field: "subJurisdictionIds", key: "subJurisdictionUnknown" });
    });

    it("should map a missing region", () => {
      // Act
      const result = mapForeignKeyConstraintError({ code: "P2003", meta: { field_name: "location_region_region_id_fkey (index)" } });

      // Assert
      expect(result).toEqual({ field: "regionIds", key: "regionUnknown" });
    });

    it("should map any other foreign key failure to a save failure", () => {
      // Act & Assert
      expect(mapForeignKeyConstraintError({ code: "P2003", meta: {} })).toEqual({ field: "save", key: "saveFailed" });
    });

    it("should ignore other errors", () => {
      // Act & Assert
      expect(mapForeignKeyConstraintError({ code: "P2002" })).toBeNull();
    });
  });

  describe("isRecordNotFoundError", () => {
    it("should detect P2025 only", () => {
      // Act & Assert
      expect(isRecordNotFoundError({ code: "P2025" })).toBe(true);
      expect(isRecordNotFoundError({ code: "P2002" })).toBe(false);
      expect(isRecordNotFoundError("P2025")).toBe(false);
    });
  });
});
