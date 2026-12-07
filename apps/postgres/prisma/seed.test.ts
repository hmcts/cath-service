import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock the prisma client
const mockPrisma = {
  $disconnect: vi.fn()
};

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: mockPrisma
}));

// Reference-data seeding is delegated to @hmcts/location (tested there).
const mockSeedReferenceData = vi.fn();
vi.mock("@hmcts/location", () => ({
  seedReferenceData: mockSeedReferenceData
}));

describe("Seed Script", () => {
  let consoleLogSpy: any;
  let consoleErrorSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    mockSeedReferenceData.mockResolvedValue(undefined);
  });

  afterEach(() => {
    consoleLogSpy.mockRestore();
    consoleErrorSpy.mockRestore();
    vi.resetModules();
  });

  describe("main", () => {
    it("should delegate reference data seeding to seedReferenceData", async () => {
      // Act
      await import("./seed.js");
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Assert
      expect(mockSeedReferenceData).toHaveBeenCalledTimes(1);
    });

    it("should complete successfully and disconnect from database", async () => {
      // Act
      await import("./seed.js");
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Assert
      expect(consoleLogSpy).toHaveBeenCalledWith("Starting seed...");
      expect(consoleLogSpy).toHaveBeenCalledWith("Seed completed successfully!");
    });

    it("should handle errors and disconnect from database", async () => {
      // Arrange
      mockSeedReferenceData.mockRejectedValue(new Error("Database connection failed"));
      const processExitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

      // Act
      await import("./seed.js");
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Assert
      expect(consoleErrorSpy).toHaveBeenCalledWith("Error during seed:", expect.any(Error));
      expect(mockPrisma.$disconnect).toHaveBeenCalled();
      expect(processExitSpy).toHaveBeenCalledWith(1);
      processExitSpy.mockRestore();
    });
  });
});
