import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock the prisma client
const mockPrisma = {
  region: {
    count: vi.fn(),
    upsert: vi.fn()
  },
  jurisdiction: {
    count: vi.fn(),
    upsert: vi.fn()
  },
  subJurisdiction: {
    count: vi.fn(),
    upsert: vi.fn()
  },
  location: {
    count: vi.fn(),
    upsert: vi.fn(),
    findUnique: vi.fn()
  },
  locationMetadata: {
    upsert: vi.fn()
  }
};

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: mockPrisma
}));

// Mock location data
const mockLocationData = {
  regions: [
    { regionId: 1, name: "Test Region 1", welshName: "Rhanbarth Prawf 1" },
    { regionId: 2, name: "Test Region 2", welshName: "Rhanbarth Prawf 2" }
  ],
  jurisdictions: [
    { jurisdictionId: 1, name: "Test Jurisdiction 1", welshName: "Awdurdodaeth Prawf 1" },
    { jurisdictionId: 2, name: "Test Jurisdiction 2", welshName: "Awdurdodaeth Prawf 2" }
  ],
  subJurisdictions: [
    {
      subJurisdictionId: 1,
      name: "Test Sub-Jurisdiction 1",
      welshName: "Is-awdurdodaeth Prawf 1",
      jurisdictionId: 1
    },
    {
      subJurisdictionId: 2,
      name: "Test Sub-Jurisdiction 2",
      welshName: "Is-awdurdodaeth Prawf 2",
      jurisdictionId: 2
    }
  ],
  locationMetadata: [
    {
      locationId: 9,
      cautionMessage: "<strong>Please note:</strong> Test caution",
      welshCautionMessage: "<strong>Sylwer:</strong> Rhybudd prawf"
    }
  ]
};

vi.mock("./location-data.js", () => ({
  locationData: mockLocationData
}));

// Mock seedListTypes
const mockSeedListTypes = vi.fn().mockResolvedValue(undefined);
vi.mock("./seed-list-types.js", () => ({
  seedListTypes: mockSeedListTypes
}));

describe("seed-data", () => {
  let originalEnv: NodeJS.ProcessEnv;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    originalEnv = { ...process.env };
    consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.clearAllMocks();
    mockSeedListTypes.mockResolvedValue(undefined);
  });

  afterEach(() => {
    process.env = originalEnv;
    consoleLogSpy.mockRestore();
  });

  describe("shouldSeed", () => {
    it("should return false when ENVIRONMENT is prod", async () => {
      process.env.ENVIRONMENT = "prod";
      const { seedLocationData } = await import("./seed-data.js");

      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Checking if location data seeding is needed...");
      expect(consoleLogSpy).toHaveBeenCalledWith("Skipping seed: ENVIRONMENT is prod");
      expect(mockPrisma.region.count).not.toHaveBeenCalled();
    });

    it("should return false when CI is true", async () => {
      process.env.NODE_ENV = "development";
      process.env.CI = "true";
      const { seedLocationData } = await import("./seed-data.js");

      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Checking if location data seeding is needed...");
      expect(consoleLogSpy).toHaveBeenCalledWith("Skipping seed: Running in CI environment");
      expect(mockPrisma.region.count).not.toHaveBeenCalled();
    });

    it("should return false when tables already contain data (region not empty)", async () => {
      process.env.NODE_ENV = "development";
      process.env.CI = "false";
      mockPrisma.region.count.mockResolvedValue(1);
      mockPrisma.jurisdiction.count.mockResolvedValue(0);
      mockPrisma.subJurisdiction.count.mockResolvedValue(0);
      mockPrisma.region.upsert.mockResolvedValue({});
      mockPrisma.jurisdiction.upsert.mockResolvedValue({});
      mockPrisma.subJurisdiction.upsert.mockResolvedValue({});

      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Checking if location data seeding is needed...");
      expect(consoleLogSpy).toHaveBeenCalledWith("Skipping seed: Tables already contain data");
      expect(mockPrisma.region.upsert).toHaveBeenCalledTimes(mockLocationData.regions.length);
      expect(mockPrisma.jurisdiction.upsert).toHaveBeenCalledTimes(mockLocationData.jurisdictions.length);
      expect(mockPrisma.subJurisdiction.upsert).toHaveBeenCalledTimes(mockLocationData.subJurisdictions.length);
      expect(mockPrisma.location.upsert).not.toHaveBeenCalled();
      expect(mockSeedListTypes).toHaveBeenCalledTimes(1);
    });

    it("should return false when tables already contain data (jurisdiction not empty)", async () => {
      process.env.NODE_ENV = "development";
      process.env.CI = "false";
      mockPrisma.region.count.mockResolvedValue(0);
      mockPrisma.jurisdiction.count.mockResolvedValue(1);
      mockPrisma.subJurisdiction.count.mockResolvedValue(0);
      mockPrisma.region.upsert.mockResolvedValue({});
      mockPrisma.jurisdiction.upsert.mockResolvedValue({});
      mockPrisma.subJurisdiction.upsert.mockResolvedValue({});

      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Skipping seed: Tables already contain data");
      expect(mockPrisma.region.upsert).toHaveBeenCalledTimes(mockLocationData.regions.length);
      expect(mockPrisma.jurisdiction.upsert).toHaveBeenCalledTimes(mockLocationData.jurisdictions.length);
      expect(mockPrisma.subJurisdiction.upsert).toHaveBeenCalledTimes(mockLocationData.subJurisdictions.length);
      expect(mockPrisma.location.upsert).not.toHaveBeenCalled();
      expect(mockSeedListTypes).toHaveBeenCalledTimes(1);
    });

    it("should seed when reference tables are empty even if locations are already loaded", async () => {
      // Arrange
      process.env.NODE_ENV = "development";
      process.env.CI = "false";
      mockPrisma.region.count.mockResolvedValue(0);
      mockPrisma.jurisdiction.count.mockResolvedValue(0);
      mockPrisma.subJurisdiction.count.mockResolvedValue(0);
      mockPrisma.location.count.mockResolvedValue(290);
      const { seedLocationData } = await import("./seed-data.js");

      // Act
      await seedLocationData();

      // Assert
      expect(consoleLogSpy).toHaveBeenCalledWith("Seeding location reference data...");
      expect(mockPrisma.location.count).not.toHaveBeenCalled();
    });

    it("should return true when all tables are empty", async () => {
      process.env.NODE_ENV = "development";
      process.env.CI = "false";
      mockPrisma.region.count.mockResolvedValue(0);
      mockPrisma.jurisdiction.count.mockResolvedValue(0);
      mockPrisma.subJurisdiction.count.mockResolvedValue(0);
      mockPrisma.region.upsert.mockResolvedValue({});
      mockPrisma.jurisdiction.upsert.mockResolvedValue({});
      mockPrisma.subJurisdiction.upsert.mockResolvedValue({});

      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Seeding location reference data...");
      expect(mockPrisma.region.upsert).toHaveBeenCalled();
    });
  });

  describe("seedLocationData", () => {
    beforeEach(() => {
      process.env.NODE_ENV = "development";
      process.env.CI = "false";
      mockPrisma.region.count.mockResolvedValue(0);
      mockPrisma.jurisdiction.count.mockResolvedValue(0);
      mockPrisma.subJurisdiction.count.mockResolvedValue(0);
      mockPrisma.region.upsert.mockResolvedValue({});
      mockPrisma.jurisdiction.upsert.mockResolvedValue({});
      mockPrisma.subJurisdiction.upsert.mockResolvedValue({});
    });

    it("should seed regions correctly", async () => {
      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Seeding regions...");
      expect(mockPrisma.region.upsert).toHaveBeenCalledTimes(mockLocationData.regions.length);
      expect(mockPrisma.region.upsert).toHaveBeenCalledWith({
        where: { regionId: 1 },
        create: {
          regionId: 1,
          name: "Test Region 1",
          welshName: "Rhanbarth Prawf 1"
        },
        update: {
          name: "Test Region 1",
          welshName: "Rhanbarth Prawf 1"
        }
      });
      expect(consoleLogSpy).toHaveBeenCalledWith(`Seeded ${mockLocationData.regions.length} regions`);
    });

    it("should seed jurisdictions correctly", async () => {
      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Seeding jurisdictions...");
      expect(mockPrisma.jurisdiction.upsert).toHaveBeenCalledTimes(mockLocationData.jurisdictions.length);
      expect(mockPrisma.jurisdiction.upsert).toHaveBeenCalledWith({
        where: { jurisdictionId: 1 },
        create: {
          jurisdictionId: 1,
          name: "Test Jurisdiction 1",
          welshName: "Awdurdodaeth Prawf 1"
        },
        update: {
          name: "Test Jurisdiction 1",
          welshName: "Awdurdodaeth Prawf 1"
        }
      });
      expect(consoleLogSpy).toHaveBeenCalledWith(`Seeded ${mockLocationData.jurisdictions.length} jurisdictions`);
    });

    it("should seed sub-jurisdictions correctly", async () => {
      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Seeding sub-jurisdictions...");
      expect(mockPrisma.subJurisdiction.upsert).toHaveBeenCalledTimes(mockLocationData.subJurisdictions.length);
      expect(mockPrisma.subJurisdiction.upsert).toHaveBeenCalledWith({
        where: { subJurisdictionId: 1 },
        create: {
          subJurisdictionId: 1,
          name: "Test Sub-Jurisdiction 1",
          welshName: "Is-awdurdodaeth Prawf 1",
          jurisdictionId: 1
        },
        update: {
          name: "Test Sub-Jurisdiction 1",
          welshName: "Is-awdurdodaeth Prawf 1",
          jurisdictionId: 1
        }
      });
      expect(consoleLogSpy).toHaveBeenCalledWith(`Seeded ${mockLocationData.subJurisdictions.length} sub-jurisdictions`);
    });

    it("should never create, update or link locations", async () => {
      // Arrange
      const { seedLocationData } = await import("./seed-data.js");

      // Act
      await seedLocationData();

      // Assert
      expect(mockPrisma.location.upsert).not.toHaveBeenCalled();
      expect(consoleLogSpy).not.toHaveBeenCalledWith("Seeding locations...");
    });

    it("should create caution message metadata when its location exists, without overwriting an existing row", async () => {
      // Arrange
      mockPrisma.location.findUnique.mockResolvedValue({ locationId: 9 });
      const { seedLocationData } = await import("./seed-data.js");

      // Act
      await seedLocationData();

      // Assert
      expect(mockPrisma.location.findUnique).toHaveBeenCalledWith({ where: { locationId: 9 }, select: { locationId: true } });
      expect(mockPrisma.locationMetadata.upsert).toHaveBeenCalledTimes(1);
      expect(mockPrisma.locationMetadata.upsert).toHaveBeenCalledWith({
        where: { locationId: 9 },
        create: {
          locationId: 9,
          cautionMessage: "<strong>Please note:</strong> Test caution",
          welshCautionMessage: "<strong>Sylwer:</strong> Rhybudd prawf"
        },
        update: {}
      });
    });

    it("should skip caution message metadata when its location has not been loaded", async () => {
      // Arrange
      mockPrisma.location.findUnique.mockResolvedValue(null);
      const { seedLocationData } = await import("./seed-data.js");

      // Act
      await seedLocationData();

      // Assert
      expect(mockPrisma.locationMetadata.upsert).not.toHaveBeenCalled();
      expect(consoleLogSpy).toHaveBeenCalledWith("Skipping location metadata for location 9: location not loaded yet");
    });

    it("should seed caution message metadata when reference tables already contain data", async () => {
      // Arrange
      mockPrisma.region.count.mockResolvedValue(5);
      mockPrisma.location.findUnique.mockResolvedValue({ locationId: 9 });
      const { seedLocationData } = await import("./seed-data.js");

      // Act
      await seedLocationData();

      // Assert
      expect(mockPrisma.locationMetadata.upsert).toHaveBeenCalledTimes(1);
      expect(mockPrisma.locationMetadata.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { locationId: 9 }, update: {} }));
    });

    it("should log completion message", async () => {
      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      expect(consoleLogSpy).toHaveBeenCalledWith("Location reference data seeding completed successfully");
    });

    it("should seed list types after sub-jurisdictions", async () => {
      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      // Verify seedListTypes was called
      expect(mockSeedListTypes).toHaveBeenCalledTimes(1);
    });

    it("should complete full seeding workflow in correct order", async () => {
      const { seedLocationData } = await import("./seed-data.js");
      await seedLocationData();

      const calls = consoleLogSpy.mock.calls.map((call) => call[0]);

      expect(calls.indexOf("Checking if location data seeding is needed...")).toBeLessThan(calls.indexOf("Seeding location reference data..."));
      expect(calls.indexOf("Seeding location reference data...")).toBeLessThan(calls.indexOf("Seeding regions..."));
      expect(calls.indexOf("Seeding regions...")).toBeLessThan(calls.indexOf("Seeding jurisdictions..."));
      expect(calls.indexOf("Seeding jurisdictions...")).toBeLessThan(calls.indexOf("Seeding sub-jurisdictions..."));
      expect(calls.indexOf("Seeding sub-jurisdictions...")).toBeLessThan(calls.indexOf("Location reference data seeding completed successfully"));

      // Verify seedListTypes was called
      expect(mockSeedListTypes).toHaveBeenCalledTimes(1);
    });
  });

  describe("seedLocationMetadata", () => {
    it("should create metadata for each loaded location", async () => {
      // Arrange
      mockPrisma.location.findUnique.mockResolvedValue({ locationId: 9 });
      const { seedLocationMetadata } = await import("./seed-data.js");

      // Act
      await seedLocationMetadata();

      // Assert
      expect(mockPrisma.locationMetadata.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { locationId: 9 }, update: {} }));
      expect(mockPrisma.region.upsert).not.toHaveBeenCalled();
    });
  });
});
