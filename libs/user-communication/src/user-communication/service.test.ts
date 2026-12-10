import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTtlCache } from "./message-cache.js";
import { findAllUsersCommunications, findCommunicationsForLocation, findCommunicationsForUser } from "./queries.js";
import { getAllUsersMessages, getLocationMessages, getUserMessages } from "./service.js";

vi.mock("./queries.js", () => ({
  findAllUsersCommunications: vi.fn(),
  findCommunicationsForUser: vi.fn(),
  findCommunicationsForLocation: vi.fn()
}));

vi.mock("./message-cache.js", () => ({
  createTtlCache: vi.fn((load: () => Promise<unknown>) => ({ get: () => load() })),
  readCacheTtlMs: vi.fn(() => 12345)
}));

const CACHE_CREATION_ARGS = vi.mocked(createTtlCache).mock.calls[0];

describe("user communication service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("getAllUsersMessages", () => {
    it("should load all-users rows through a cache built with the configured TTL", async () => {
      // Arrange
      vi.mocked(findAllUsersCommunications).mockResolvedValue([]);

      // Act
      await getAllUsersMessages("en");

      // Assert
      expect(CACHE_CREATION_ARGS).toEqual([findAllUsersCommunications, 12345, []]);
      expect(findAllUsersCommunications).toHaveBeenCalledTimes(1);
    });

    it("should return English messages for the en locale", async () => {
      // Arrange
      vi.mocked(findAllUsersCommunications).mockResolvedValue([
        { message: "Maintenance tonight", welshMessage: "Cynnal a chadw heno" },
        { message: "New lists available", welshMessage: null }
      ]);

      // Act
      const result = await getAllUsersMessages("en");

      // Assert
      expect(result).toEqual(["Maintenance tonight", "New lists available"]);
    });

    it("should return Welsh messages for the cy locale", async () => {
      // Arrange
      vi.mocked(findAllUsersCommunications).mockResolvedValue([{ message: "Maintenance tonight", welshMessage: "Cynnal a chadw heno" }]);

      // Act
      const result = await getAllUsersMessages("cy");

      // Assert
      expect(result).toEqual(["Cynnal a chadw heno"]);
    });

    it.each([null, "", "   "])("should fall back to English when the Welsh message is %j", async (welshMessage) => {
      // Arrange
      vi.mocked(findAllUsersCommunications).mockResolvedValue([{ message: "Maintenance tonight", welshMessage }]);

      // Act
      const result = await getAllUsersMessages("cy");

      // Assert
      expect(result).toEqual(["Maintenance tonight"]);
    });

    it("should trim messages and drop blank ones", async () => {
      // Arrange
      vi.mocked(findAllUsersCommunications).mockResolvedValue([
        { message: "  Padded  ", welshMessage: null },
        { message: "   ", welshMessage: null },
        { message: "", welshMessage: null }
      ]);

      // Act
      const result = await getAllUsersMessages("en");

      // Assert
      expect(result).toEqual(["Padded"]);
    });

    it("should return an empty list and log when the lookup fails", async () => {
      // Arrange
      vi.mocked(findAllUsersCommunications).mockRejectedValue(new Error("db down"));

      // Act
      const result = await getAllUsersMessages("en");

      // Assert
      expect(result).toEqual([]);
      expect(console.error).toHaveBeenCalledWith("Failed to load communication banners", "db down");
    });
  });

  describe("getUserMessages", () => {
    it("should return messages for the user's role and provenance", async () => {
      // Arrange
      vi.mocked(findCommunicationsForUser).mockResolvedValue([{ message: "For verified users", welshMessage: "Ar gyfer defnyddwyr" }]);

      // Act
      const result = await getUserMessages({ role: "VERIFIED", provenance: "CFT_IDAM" }, "cy");

      // Assert
      expect(result).toEqual(["Ar gyfer defnyddwyr"]);
      expect(findCommunicationsForUser).toHaveBeenCalledWith({ role: "VERIFIED", provenance: "CFT_IDAM" });
    });

    it("should return an empty list without querying when there is no user", async () => {
      // Act
      const result = await getUserMessages(undefined, "en");

      // Assert
      expect(result).toEqual([]);
      expect(findCommunicationsForUser).not.toHaveBeenCalled();
    });

    it("should return an empty list and log when the lookup fails", async () => {
      // Arrange
      vi.mocked(findCommunicationsForUser).mockRejectedValue(new Error("db down"));

      // Act
      const result = await getUserMessages({ role: "VERIFIED" }, "en");

      // Assert
      expect(result).toEqual([]);
      expect(console.error).toHaveBeenCalledWith("Failed to load communication banners", "db down");
    });
  });

  describe("getLocationMessages", () => {
    it("should return messages for the location", async () => {
      // Arrange
      const location = { locationId: 9001, subJurisdictions: [1] };
      vi.mocked(findCommunicationsForLocation).mockResolvedValue([{ message: "Court closed", welshMessage: null }]);

      // Act
      const result = await getLocationMessages(location, "en");

      // Assert
      expect(result).toEqual(["Court closed"]);
      expect(findCommunicationsForLocation).toHaveBeenCalledWith(location);
    });

    it("should return an empty list and log when the lookup fails", async () => {
      // Arrange
      vi.mocked(findCommunicationsForLocation).mockRejectedValue("not an error");

      // Act
      const result = await getLocationMessages({ locationId: 1, subJurisdictions: [] }, "en");

      // Assert
      expect(result).toEqual([]);
      expect(console.error).toHaveBeenCalledWith("Failed to load communication banners", "not an error");
    });
  });
});
