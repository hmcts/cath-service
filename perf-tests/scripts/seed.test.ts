import { describe, expect, it, vi } from "vitest";
import { newRunId, seedRun } from "./seed.js";
import type { TestSupportClient } from "./test-support-client.js";

const FILTERS = { regionId: 24, subJurisdictionIds: [31, 32] };

function fakeClient() {
  let nextLocationId = 500;
  return vi.fn(async (_method: string, endpoint: string) => {
    if (endpoint === "/locations") return { locationId: nextLocationId++ };
    if (endpoint === "/users") return { userId: "user-id" };
    return {};
  }) as unknown as TestSupportClient & ReturnType<typeof vi.fn>;
}

describe("seedRun", () => {
  it("should create the run's locations with a reference for every provenance and the chosen region and sub-jurisdictions", async () => {
    // Arrange
    const api = fakeClient();

    // Act
    const locationIds = await seedRun(api, "PERF_1_", { locations: 2, subscribersPerLocation: 1, ...FILTERS });

    // Assert
    expect(locationIds).toEqual(["500", "501"]);
    expect(api).toHaveBeenCalledWith("POST", "/locations", {
      name: "PERF_1_Court 1",
      welshName: "PERF_1_Llys 1",
      locationReferences: [{ provenance: "SNL" }, { provenance: "PDDA" }, { provenance: "COMMON_PLATFORM" }],
      regionIds: [24],
      subJurisdictionIds: [31, 32]
    });
  });

  it("should subscribe distinct, run-prefixed addresses to each location", async () => {
    // Arrange
    const api = fakeClient();

    // Act
    await seedRun(api, "PERF_1_", { locations: 2, subscribersPerLocation: 2, ...FILTERS });

    // Assert
    const emails = api.mock.calls.filter(([, endpoint]) => endpoint === "/users").map(([, , body]) => (body as { email: string }).email);
    expect(emails.sort()).toEqual(["PERF_1_1-1@example.com", "PERF_1_1-2@example.com", "PERF_1_2-1@example.com", "PERF_1_2-2@example.com"]);
    expect(api).toHaveBeenCalledWith("POST", "/subscriptions", { userId: "user-id", searchType: "LOCATION_ID", searchValue: "501" });
  });

  it("should create locations but no users or subscriptions when there are no subscribers per location", async () => {
    // Arrange
    const api = fakeClient();

    // Act
    const locationIds = await seedRun(api, "PERF_1_", { locations: 3, subscribersPerLocation: 0, ...FILTERS });

    // Assert
    expect(locationIds).toEqual(["500", "501", "502"]);
    expect(api.mock.calls.map(([, endpoint]) => endpoint)).toEqual(["/locations", "/locations", "/locations"]);
  });

  it("should seed nothing when no locations are requested", async () => {
    // Arrange
    const api = fakeClient();

    // Act
    const locationIds = await seedRun(api, "PERF_1_", { locations: 0, subscribersPerLocation: 5, ...FILTERS });

    // Assert
    expect(locationIds).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });

  it("should stop seeding and reject when the test-support API fails", async () => {
    // Arrange
    const api = vi.fn(async () => {
      throw new Error("POST /test-support/locations failed: 500 boom");
    }) as unknown as TestSupportClient & ReturnType<typeof vi.fn>;

    // Act
    const seeding = seedRun(api, "PERF_1_", { locations: 2, subscribersPerLocation: 1, ...FILTERS });

    // Assert
    await expect(seeding).rejects.toThrow("POST /test-support/locations failed: 500 boom");
    expect(api).toHaveBeenCalledTimes(1);
  });
});

describe("newRunId", () => {
  it("should build a prefix the test-support cleanup accepts and the E2E stale sweep ignores", () => {
    // Act
    const runId = newRunId(1796313542599);

    // Assert
    expect(runId).toBe("PERF_1796313542599_");
    expect(runId.startsWith("E2E_")).toBe(false);
  });
});
