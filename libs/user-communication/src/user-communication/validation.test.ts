import { getAllSubJurisdictions, getLocationsByIds } from "@hmcts/location";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type CommunicationForm, parseCommunicationForm, toDatabaseId, validateCommunication } from "./validation.js";

vi.mock("@hmcts/location", () => ({
  getLocationsByIds: vi.fn(),
  getAllSubJurisdictions: vi.fn()
}));

const BASE_FORM: CommunicationForm = {
  communicationType: "ALL_USERS",
  message: "Planned maintenance",
  welshMessage: null,
  userRoles: [],
  userProvenances: [],
  locationIds: [],
  subJurisdictionIds: []
};

function buildForm(overrides: Partial<CommunicationForm> = {}): CommunicationForm {
  return { ...BASE_FORM, ...overrides };
}

function location(locationId: number) {
  return { locationId, name: `Court ${locationId}`, welshName: `Llys ${locationId}`, regions: [], subJurisdictions: [] };
}

describe("user communication validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getLocationsByIds).mockResolvedValue([]);
    vi.mocked(getAllSubJurisdictions).mockResolvedValue([
      { subJurisdictionId: 3, name: "Civil Court", welshName: "Llys Sifil", jurisdictionId: 1 },
      { subJurisdictionId: 7, name: "Family Court", welshName: "Llys Teulu", jurisdictionId: 2 }
    ]);
  });

  describe("parseCommunicationForm", () => {
    it("should trim messages and turn a blank Welsh message into null", () => {
      // Act
      const form = parseCommunicationForm({ communicationType: " VENUE ", message: "  Closed today  ", welshMessage: "   " });

      // Assert
      expect(form.communicationType).toBe("VENUE");
      expect(form.message).toBe("Closed today");
      expect(form.welshMessage).toBeNull();
    });

    it("should normalise CRLF line breaks to LF", () => {
      // Act
      const form = parseCommunicationForm({ message: "Line one\r\nLine two", welshMessage: "Llinell un\r\nLlinell dau" });

      // Assert
      expect(form.message).toBe("Line one\nLine two");
      expect(form.welshMessage).toBe("Llinell un\nLlinell dau");
    });

    it("should turn a single checkbox value into an array", () => {
      // Act
      const form = parseCommunicationForm({ userRoles: "VERIFIED", userProvenances: "SSO", subJurisdictionIds: "3" });

      // Assert
      expect(form.userRoles).toEqual(["VERIFIED"]);
      expect(form.userProvenances).toEqual(["SSO"]);
      expect(form.subJurisdictionIds).toEqual(["3"]);
    });

    it("should keep multiple checkbox values and drop blanks and non-strings", () => {
      // Act
      const form = parseCommunicationForm({ userRoles: ["VERIFIED", "", "SYSTEM_ADMIN", { nested: true }] });

      // Assert
      expect(form.userRoles).toEqual(["VERIFIED", "SYSTEM_ADMIN"]);
    });

    it("should split location IDs on commas and whitespace", () => {
      // Act
      const form = parseCommunicationForm({ locationIds: " 12, 34\n56 ,,78 " });

      // Assert
      expect(form.locationIds).toEqual(["12", "34", "56", "78"]);
    });

    it("should return empty values when the body is missing", () => {
      // Act
      const form = parseCommunicationForm();

      // Assert
      expect(form).toEqual({ ...BASE_FORM, communicationType: "", message: "" });
    });

    it("should ignore a message submitted as an array", () => {
      // Act
      const form = parseCommunicationForm({ message: ["one", "two"] });

      // Assert
      expect(form.message).toBe("");
    });
  });

  describe("toDatabaseId", () => {
    it("should accept a positive integer", () => {
      expect(toDatabaseId("42")).toBe(42);
    });

    it.each(["0", "-1", "1.5", "abc", "007", "2147483648"])("should reject %s", (value) => {
      expect(toDatabaseId(value)).toBeNull();
    });
  });

  describe("validateCommunication", () => {
    it("should return no errors for a valid all-users communication", async () => {
      // Act
      const errors = await validateCommunication(buildForm());

      // Assert
      expect(errors).toEqual([]);
      expect(getLocationsByIds).not.toHaveBeenCalled();
      expect(getAllSubJurisdictions).not.toHaveBeenCalled();
    });

    it("should return typeRequired when no type is chosen", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "" }));

      // Assert
      expect(errors).toEqual([{ field: "communicationType", code: "typeRequired" }]);
    });

    it("should return typeRequired for an unknown type", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "EVERYONE" }));

      // Assert
      expect(errors).toEqual([{ field: "communicationType", code: "typeRequired" }]);
    });

    it("should return rolesRequired when no role is chosen", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "USER_ROLE" }));

      // Assert
      expect(errors).toEqual([{ field: "userRoles", code: "rolesRequired" }]);
    });

    it("should return rolesRequired when a role is not on the list", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "USER_ROLE", userRoles: ["VERIFIED", "SUPER_USER"] }));

      // Assert
      expect(errors).toEqual([{ field: "userRoles", code: "rolesRequired" }]);
    });

    it("should accept known roles", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "USER_ROLE", userRoles: ["VERIFIED", "INTERNAL_ADMIN_LOCAL"] }));

      // Assert
      expect(errors).toEqual([]);
    });

    it("should return provenancesRequired when no sign-in provider is chosen", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "USER_PROVENANCE" }));

      // Assert
      expect(errors).toEqual([{ field: "userProvenances", code: "provenancesRequired" }]);
    });

    it("should return provenancesRequired when a sign-in provider is not on the list", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "USER_PROVENANCE", userProvenances: ["GOOGLE"] }));

      // Assert
      expect(errors).toEqual([{ field: "userProvenances", code: "provenancesRequired" }]);
    });

    it("should accept known sign-in providers", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "USER_PROVENANCE", userProvenances: ["CRIME_IDAM", "PI_AAD"] }));

      // Assert
      expect(errors).toEqual([]);
    });

    it("should return locationsRequired when no location ID is entered", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "VENUE" }));

      // Assert
      expect(errors).toEqual([{ field: "locationIds", code: "locationsRequired" }]);
      expect(getLocationsByIds).not.toHaveBeenCalled();
    });

    it("should return locationsInvalid when a location ID is not a number", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "VENUE", locationIds: ["12", "abc"] }));

      // Assert
      expect(errors).toEqual([{ field: "locationIds", code: "locationsInvalid" }]);
      expect(getLocationsByIds).not.toHaveBeenCalled();
    });

    it("should return locationsNotFound with the unknown IDs, checking all IDs in one query", async () => {
      // Arrange
      vi.mocked(getLocationsByIds).mockResolvedValue([location(12)]);

      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "VENUE", locationIds: ["12", "99", "12", "100"] }));

      // Assert
      expect(errors).toEqual([{ field: "locationIds", code: "locationsNotFound", values: ["99", "100"] }]);
      expect(getLocationsByIds).toHaveBeenCalledTimes(1);
      expect(getLocationsByIds).toHaveBeenCalledWith([12, 99, 100]);
    });

    it("should return locationsNotFound for an ID above the database integer limit without querying it", async () => {
      // Arrange
      vi.mocked(getLocationsByIds).mockResolvedValue([location(12)]);

      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "VENUE", locationIds: ["12", "3000000000"] }));

      // Assert
      expect(errors).toEqual([{ field: "locationIds", code: "locationsNotFound", values: ["3000000000"] }]);
      expect(getLocationsByIds).toHaveBeenCalledWith([12]);
    });

    it("should accept location IDs that all exist", async () => {
      // Arrange
      vi.mocked(getLocationsByIds).mockResolvedValue([location(12), location(34)]);

      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "VENUE", locationIds: ["12", "34"] }));

      // Assert
      expect(errors).toEqual([]);
    });

    it("should return subJurisdictionsRequired when no jurisdiction is chosen", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "JURISDICTION" }));

      // Assert
      expect(errors).toEqual([{ field: "subJurisdictionIds", code: "subJurisdictionsRequired" }]);
      expect(getAllSubJurisdictions).not.toHaveBeenCalled();
    });

    it("should return subJurisdictionsNotFound when a sub-jurisdiction ID is not a number", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "JURISDICTION", subJurisdictionIds: ["three"] }));

      // Assert
      expect(errors).toEqual([{ field: "subJurisdictionIds", code: "subJurisdictionsNotFound" }]);
    });

    it("should return subJurisdictionsNotFound when a selected sub-jurisdiction no longer exists", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "JURISDICTION", subJurisdictionIds: ["3", "999"] }));

      // Assert
      expect(errors).toEqual([{ field: "subJurisdictionIds", code: "subJurisdictionsNotFound" }]);
    });

    it("should accept sub-jurisdictions that exist", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "JURISDICTION", subJurisdictionIds: ["3", "7"] }));

      // Assert
      expect(errors).toEqual([]);
    });

    it("should return messageRequired when the English message is blank", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ message: "" }));

      // Assert
      expect(errors).toEqual([{ field: "message", code: "messageRequired" }]);
    });

    it("should return messageTooLong when the English message is over 1,000 characters", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ message: "a".repeat(1_001) }));

      // Assert
      expect(errors).toEqual([{ field: "message", code: "messageTooLong" }]);
    });

    it("should accept an English message of exactly 1,000 characters", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ message: "a".repeat(1_000) }));

      // Assert
      expect(errors).toEqual([]);
    });

    it("should return welshMessageTooLong when the Welsh message is over 1,000 characters", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ welshMessage: "a".repeat(1_001) }));

      // Assert
      expect(errors).toEqual([{ field: "welshMessage", code: "welshMessageTooLong" }]);
    });

    it("should ignore targets that belong to a different type", async () => {
      // Act
      const errors = await validateCommunication(
        buildForm({ communicationType: "ALL_USERS", userRoles: ["BOGUS"], userProvenances: ["BOGUS"], locationIds: ["abc"], subJurisdictionIds: ["x"] })
      );

      // Assert
      expect(errors).toEqual([]);
      expect(getLocationsByIds).not.toHaveBeenCalled();
    });

    it("should return errors in form order", async () => {
      // Act
      const errors = await validateCommunication(buildForm({ communicationType: "USER_ROLE", message: "", welshMessage: "a".repeat(1_001) }));

      // Assert
      expect(errors.map((error) => error.field)).toEqual(["userRoles", "message", "welshMessage"]);
    });
  });
});
