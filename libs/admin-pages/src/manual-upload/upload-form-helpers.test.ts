import { getLocationByName } from "@hmcts/location";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveLocationIdFromName } from "./upload-form-helpers.js";

vi.mock("@hmcts/location", () => ({
  getLocationByName: vi.fn()
}));

const COURT = { locationId: 92391, name: "Non-Strategic Upload Court 1", welshName: "Llys 1", regions: [], subJurisdictions: [] };

describe("resolveLocationIdFromName", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getLocationByName).mockImplementation(async (name: string) => (name === COURT.name ? COURT : undefined));
  });

  it("should leave a numeric locationId unchanged without looking anything up", async () => {
    // Arrange
    const formData = { locationId: "92391", locationName: "Non-Strategic Upload Court 1" };

    // Act
    const result = await resolveLocationIdFromName(formData);

    // Assert
    expect(result).toBe(formData);
    expect(getLocationByName).not.toHaveBeenCalled();
  });

  it("should resolve the court name posted as locationId when the autocomplete has not loaded", async () => {
    // Arrange
    const formData = { locationId: "Non-Strategic Upload Court 1" };

    // Act
    const result = await resolveLocationIdFromName(formData);

    // Assert
    expect(result).toEqual({ locationId: "92391", locationName: "Non-Strategic Upload Court 1" });
  });

  it("should resolve the court-display name when locationId is empty", async () => {
    // Arrange
    const formData = { locationId: "", locationName: "  Non-Strategic Upload Court 1 " };

    // Act
    const result = await resolveLocationIdFromName(formData);

    // Assert
    expect(getLocationByName).toHaveBeenCalledWith("Non-Strategic Upload Court 1");
    expect(result.locationId).toBe("92391");
  });

  it("should leave the form unchanged when no court has that exact name, so validation still reports it", async () => {
    // Arrange
    const formData = { locationId: "Non-Strategic", locationName: undefined };

    // Act
    const result = await resolveLocationIdFromName(formData);

    // Assert
    expect(result).toBe(formData);
  });

  it("should not look anything up when no court was given", async () => {
    // Arrange
    const formData = { locationId: "", locationName: "" };

    // Act
    const result = await resolveLocationIdFromName(formData);

    // Assert
    expect(result).toBe(formData);
    expect(getLocationByName).not.toHaveBeenCalled();
  });
});
