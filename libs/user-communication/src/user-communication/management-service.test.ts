import { getAllSubJurisdictions, getLocationsByIds } from "@hmcts/location";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCommunication, deleteCommunication, findAllCommunications, findCommunicationById, updateCommunication } from "./management-queries.js";
import {
  communicationFormValues,
  getCommunication,
  getSubJurisdictionOptions,
  listCommunications,
  removeCommunication,
  saveCommunication
} from "./management-service.js";
import type { UserCommunicationRecord } from "./model.js";

vi.mock("@hmcts/location", () => ({
  getLocationsByIds: vi.fn(),
  getAllSubJurisdictions: vi.fn()
}));

vi.mock("./management-queries.js", () => ({
  findAllCommunications: vi.fn(),
  findCommunicationById: vi.fn(),
  createCommunication: vi.fn(),
  updateCommunication: vi.fn(),
  deleteCommunication: vi.fn()
}));

const ID = "0b8f7e9c-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const NEW_ID = "1c9f8e0d-2b3c-4d5e-9f0a-1b2c3d4e5f6a";

const SUB_JURISDICTIONS = [
  { subJurisdictionId: 3, name: "Tribunal", welshName: "Tribiwnlys", jurisdictionId: 1 },
  { subJurisdictionId: 7, name: "Family Court", welshName: "Llys Teulu", jurisdictionId: 2 },
  { subJurisdictionId: 9, name: "Civil Court", welshName: "", jurisdictionId: 1 }
];

function buildRecord(overrides: Partial<UserCommunicationRecord> = {}): UserCommunicationRecord {
  return {
    id: ID,
    communicationType: "ALL_USERS",
    message: "Planned maintenance",
    welshMessage: null,
    userRoles: [],
    userProvenances: [],
    locationIds: [],
    subJurisdictionIds: [],
    createdAt: new Date("2026-12-01T09:00:00Z"),
    updatedAt: new Date("2026-12-02T10:30:00Z"),
    ...overrides
  };
}

function location(locationId: number, name: string, welshName: string) {
  return { locationId, name, welshName, regions: [], subJurisdictions: [] };
}

describe("user communication management service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getLocationsByIds).mockResolvedValue([]);
    vi.mocked(getAllSubJurisdictions).mockResolvedValue(SUB_JURISDICTIONS);
  });

  describe("listCommunications", () => {
    it("should resolve location names for every row with a single query", async () => {
      // Arrange
      vi.mocked(findAllCommunications).mockResolvedValue([
        buildRecord({ id: "a", communicationType: "VENUE", locationIds: [1, 2] }),
        buildRecord({ id: "b", communicationType: "VENUE", locationIds: [2, 3] })
      ]);
      vi.mocked(getLocationsByIds).mockResolvedValue([location(1, "Court One", "Llys Un"), location(2, "Court Two", "Llys Dau")]);

      // Act
      const result = await listCommunications();

      // Assert
      expect(getLocationsByIds).toHaveBeenCalledTimes(1);
      expect(getLocationsByIds).toHaveBeenCalledWith([1, 2, 3]);
      expect(getAllSubJurisdictions).not.toHaveBeenCalled();
      expect(result[0].targets).toEqual([
        { kind: "location", value: "1", name: "Court One", welshName: "Llys Un", isFound: true },
        { kind: "location", value: "2", name: "Court Two", welshName: "Llys Dau", isFound: true }
      ]);
      expect(result[1].targets[1]).toEqual({ kind: "location", value: "3", isFound: false });
    });

    it("should resolve sub-jurisdiction names with a single query and mark unknown IDs as not found", async () => {
      // Arrange
      vi.mocked(findAllCommunications).mockResolvedValue([
        buildRecord({ communicationType: "JURISDICTION", subJurisdictionIds: [3, 404] }),
        buildRecord({ communicationType: "JURISDICTION", subJurisdictionIds: [7] })
      ]);

      // Act
      const result = await listCommunications();

      // Assert
      expect(getAllSubJurisdictions).toHaveBeenCalledTimes(1);
      expect(getLocationsByIds).not.toHaveBeenCalled();
      expect(result[0].targets).toEqual([
        { kind: "subJurisdiction", value: "3", name: "Tribunal", welshName: "Tribiwnlys", isFound: true },
        { kind: "subJurisdiction", value: "404", isFound: false }
      ]);
    });

    it("should build role and provenance targets without querying locations", async () => {
      // Arrange
      vi.mocked(findAllCommunications).mockResolvedValue([
        buildRecord({ communicationType: "USER_ROLE", userRoles: ["VERIFIED", "RETIRED_ROLE"] }),
        buildRecord({ communicationType: "USER_PROVENANCE", userProvenances: ["SSO"] }),
        buildRecord({ communicationType: "ALL_USERS" })
      ]);

      // Act
      const result = await listCommunications();

      // Assert
      expect(getLocationsByIds).not.toHaveBeenCalled();
      expect(getAllSubJurisdictions).not.toHaveBeenCalled();
      expect(result.map((row) => row.targets)).toEqual([
        [
          { kind: "role", value: "VERIFIED", isFound: true },
          { kind: "role", value: "RETIRED_ROLE", isFound: false }
        ],
        [{ kind: "provenance", value: "SSO", isFound: true }],
        []
      ]);
    });

    it("should ignore stale targets that do not belong to the row's type", async () => {
      // Arrange
      vi.mocked(findAllCommunications).mockResolvedValue([buildRecord({ communicationType: "ALL_USERS", locationIds: [1], subJurisdictionIds: [3] })]);

      // Act
      const result = await listCommunications();

      // Assert
      expect(getLocationsByIds).not.toHaveBeenCalled();
      expect(getAllSubJurisdictions).not.toHaveBeenCalled();
      expect(result[0].targets).toEqual([]);
    });

    it("should return an empty list when there are no communications", async () => {
      // Arrange
      vi.mocked(findAllCommunications).mockResolvedValue([]);

      // Act
      const result = await listCommunications();

      // Assert
      expect(result).toEqual([]);
    });
  });

  describe("getCommunication", () => {
    it("should return null without querying when the id is not a UUID", async () => {
      // Act
      const result = await getCommunication("not-a-uuid");

      // Assert
      expect(result).toBeNull();
      expect(findCommunicationById).not.toHaveBeenCalled();
    });

    it("should return null when the row does not exist", async () => {
      // Arrange
      vi.mocked(findCommunicationById).mockResolvedValue(null);

      // Act
      const result = await getCommunication(ID);

      // Assert
      expect(result).toBeNull();
      expect(findCommunicationById).toHaveBeenCalledWith(ID);
    });

    it("should return the row with its resolved targets", async () => {
      // Arrange
      vi.mocked(findCommunicationById).mockResolvedValue(buildRecord({ communicationType: "VENUE", locationIds: [1] }));
      vi.mocked(getLocationsByIds).mockResolvedValue([location(1, "Court One", "Llys Un")]);

      // Act
      const result = await getCommunication(ID);

      // Assert
      expect(result?.id).toBe(ID);
      expect(result?.targets).toEqual([{ kind: "location", value: "1", name: "Court One", welshName: "Llys Un", isFound: true }]);
    });
  });

  describe("saveCommunication", () => {
    it("should create a communication when no id is given", async () => {
      // Arrange
      vi.mocked(createCommunication).mockResolvedValue({ id: NEW_ID });

      // Act
      const result = await saveCommunication({ communicationType: "ALL_USERS", message: " Maintenance ", welshMessage: "" });

      // Assert
      expect(result).toEqual({ status: "saved", id: NEW_ID, communicationType: "ALL_USERS" });
      expect(createCommunication).toHaveBeenCalledWith({
        communicationType: "ALL_USERS",
        message: "Maintenance",
        welshMessage: null,
        userRoles: [],
        userProvenances: [],
        locationIds: [],
        subJurisdictionIds: []
      });
      expect(updateCommunication).not.toHaveBeenCalled();
    });

    it("should update the communication when an id is given", async () => {
      // Arrange
      vi.mocked(updateCommunication).mockResolvedValue({ id: ID });

      // Act
      const result = await saveCommunication({ communicationType: "USER_ROLE", userRoles: ["VERIFIED", "VERIFIED"], message: "Hello" }, ID);

      // Assert
      expect(result).toEqual({ status: "saved", id: ID, communicationType: "USER_ROLE" });
      expect(updateCommunication).toHaveBeenCalledWith(ID, expect.objectContaining({ communicationType: "USER_ROLE", userRoles: ["VERIFIED"] }));
      expect(createCommunication).not.toHaveBeenCalled();
    });

    it("should keep only the chosen type's targets", async () => {
      // Arrange
      vi.mocked(getLocationsByIds).mockResolvedValue([location(12, "Court", "Llys")]);
      vi.mocked(createCommunication).mockResolvedValue({ id: NEW_ID });

      // Act
      await saveCommunication({
        communicationType: "VENUE",
        message: "Closed",
        userRoles: ["VERIFIED"],
        userProvenances: ["SSO"],
        locationIds: "12, 12",
        subJurisdictionIds: ["3"]
      });

      // Assert
      expect(createCommunication).toHaveBeenCalledWith(
        expect.objectContaining({ userRoles: [], userProvenances: [], locationIds: [12], subJurisdictionIds: [] })
      );
    });

    it("should store numeric sub-jurisdiction IDs for a jurisdiction communication", async () => {
      // Arrange
      vi.mocked(createCommunication).mockResolvedValue({ id: NEW_ID });

      // Act
      await saveCommunication({ communicationType: "JURISDICTION", message: "Delays", subJurisdictionIds: ["7", "3"] });

      // Assert
      expect(createCommunication).toHaveBeenCalledWith(expect.objectContaining({ subJurisdictionIds: [7, 3], locationIds: [] }));
    });

    it("should return validation errors with the submitted values and not save", async () => {
      // Act
      const result = await saveCommunication({ communicationType: "VENUE", message: "", locationIds: " 12 ,abc" });

      // Assert
      expect(result).toEqual({
        status: "invalid",
        errors: [
          { field: "locationIds", code: "locationsInvalid" },
          { field: "message", code: "messageRequired" }
        ],
        values: {
          communicationType: "VENUE",
          message: "",
          welshMessage: "",
          userRoles: [],
          userProvenances: [],
          locationIds: "12, abc",
          subJurisdictionIds: []
        }
      });
      expect(createCommunication).not.toHaveBeenCalled();
      expect(updateCommunication).not.toHaveBeenCalled();
    });

    it("should return notFound without validating when the id is not a UUID", async () => {
      // Act
      const result = await saveCommunication({ communicationType: "ALL_USERS", message: "Hello" }, "123");

      // Assert
      expect(result).toEqual({ status: "notFound" });
      expect(updateCommunication).not.toHaveBeenCalled();
    });

    it("should return notFound when the row was deleted before the update", async () => {
      // Arrange
      vi.mocked(updateCommunication).mockResolvedValue(null);

      // Act
      const result = await saveCommunication({ communicationType: "ALL_USERS", message: "Hello" }, ID);

      // Assert
      expect(result).toEqual({ status: "notFound" });
    });
  });

  describe("removeCommunication", () => {
    it("should return true when the row is deleted", async () => {
      // Arrange
      vi.mocked(deleteCommunication).mockResolvedValue({ id: ID });

      // Act
      const result = await removeCommunication(ID);

      // Assert
      expect(result).toBe(true);
      expect(deleteCommunication).toHaveBeenCalledWith(ID);
    });

    it("should return false when the row was already deleted", async () => {
      // Arrange
      vi.mocked(deleteCommunication).mockResolvedValue(null);

      // Act
      const result = await removeCommunication(ID);

      // Assert
      expect(result).toBe(false);
    });

    it("should return false without querying when the id is not a UUID", async () => {
      // Act
      const result = await removeCommunication("nope");

      // Assert
      expect(result).toBe(false);
      expect(deleteCommunication).not.toHaveBeenCalled();
    });
  });

  describe("communicationFormValues", () => {
    it("should turn a stored row into form values", () => {
      // Act
      const values = communicationFormValues(buildRecord({ communicationType: "VENUE", locationIds: [12, 34], subJurisdictionIds: [3] }));

      // Assert
      expect(values).toEqual({
        communicationType: "VENUE",
        message: "Planned maintenance",
        welshMessage: "",
        userRoles: [],
        userProvenances: [],
        locationIds: "12, 34",
        subJurisdictionIds: ["3"]
      });
    });
  });

  describe("getSubJurisdictionOptions", () => {
    it("should sort English names alphabetically", async () => {
      // Act
      const options = await getSubJurisdictionOptions("en");

      // Assert
      expect(options).toEqual([
        { value: "9", text: "Civil Court" },
        { value: "7", text: "Family Court" },
        { value: "3", text: "Tribunal" }
      ]);
    });

    it("should use Welsh names, falling back to English when blank", async () => {
      // Act
      const options = await getSubJurisdictionOptions("cy");

      // Assert
      expect(options).toEqual([
        { value: "9", text: "Civil Court" },
        { value: "7", text: "Llys Teulu" },
        { value: "3", text: "Tribiwnlys" }
      ]);
    });
  });
});
