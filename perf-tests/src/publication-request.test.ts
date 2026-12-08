import { describe, expect, it } from "vitest";
import { publicationHeaders, publicationSlot, requestName } from "./publication-request.js";

const LOCATIONS = ["101", "102", "103"];
const RUN_STARTED_AT_MS = Date.UTC(2026, 11, 3, 15, 59, 2, 809);

describe("publicationSlot", () => {
  it("should cycle through the courts before moving the content date on a day", () => {
    // Act
    const slots = [0, 1, 2, 3].map((sequence) => publicationSlot(sequence, LOCATIONS, RUN_STARTED_AT_MS));

    // Assert
    expect(slots.map((slot) => slot.courtId)).toEqual(["101", "102", "103", "101"]);
    expect(slots.map((slot) => slot.contentDate)).toEqual([
      "2026-12-03T00:00:00.000Z",
      "2026-12-03T00:00:00.000Z",
      "2026-12-03T00:00:00.000Z",
      "2026-12-04T00:00:00.000Z"
    ]);
  });

  it("should give every request in a run a distinct court and content date", () => {
    // Act
    const keys = Array.from({ length: 5000 }, (_, sequence) => {
      const slot = publicationSlot(sequence, LOCATIONS, RUN_STARTED_AT_MS);
      return `${slot.courtId}:${slot.contentDate}`;
    });

    // Assert
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("should display from the run start until the day after the content date", () => {
    // Act
    const slot = publicationSlot(4, LOCATIONS, RUN_STARTED_AT_MS);

    // Assert
    expect(slot.displayFrom).toBe("2026-12-03T15:59:02.809Z");
    expect(slot.displayTo).toBe("2026-12-05T00:00:00.000Z");
  });

  it("should format dates exactly as Date#toISOString does, across leap years and centuries", () => {
    // Arrange
    const samples = [
      Date.UTC(2000, 1, 29),
      Date.UTC(2024, 1, 29, 23, 59, 59, 999),
      Date.UTC(2100, 2, 1),
      Date.UTC(1999, 11, 31, 12, 0, 0, 1),
      ...Array.from({ length: 2000 }, (_, index) => Date.UTC(2020, 0, 1) + index * 37_123_457)
    ];

    // Act
    const formatted = samples.map((ms) => publicationSlot(0, ["1"], ms).displayFrom);

    // Assert
    expect(formatted).toEqual(samples.map((ms) => new Date(ms).toISOString()));
  });

  it("should throw when no locations have been seeded", () => {
    // Act & Assert
    expect(() => publicationSlot(0, [], RUN_STARTED_AT_MS)).toThrow("No perf locations");
  });
});

describe("publicationHeaders", () => {
  it("should send the publication metadata headers from the openapi contract", () => {
    // Arrange
    const slot = publicationSlot(0, LOCATIONS, RUN_STARTED_AT_MS);

    // Act
    const headers = publicationHeaders({ listType: "CROWN_FIRM_PDDA_LIST", provenance: "PDDA" }, slot, "PERF_1_0");

    // Assert
    expect(headers).toEqual({
      "x-provenance": "PDDA",
      "x-court-id": "101",
      "x-list-type": "CROWN_FIRM_PDDA_LIST",
      "x-type": "LIST",
      "x-language": "ENGLISH",
      "x-sensitivity": "PUBLIC",
      "x-content-date": "2026-12-03T00:00:00.000Z",
      "x-display-from": "2026-12-03T15:59:02.809Z",
      "x-display-to": "2026-12-04T00:00:00.000Z",
      "x-source-artefact-id": "PERF_1_0"
    });
  });
});

describe("requestName", () => {
  it("should name each request by its payload shape so the report breaks results down by shape", () => {
    // Act & Assert
    expect(requestName("civil-and-family-50-cases")).toBe("POST /v1/publication civil-and-family-50-cases");
  });
});
