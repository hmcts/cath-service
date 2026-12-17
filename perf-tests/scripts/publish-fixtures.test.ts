import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { publisher, publishFixtures, splitLocations } from "./publish-fixtures.js";

const RUN = { runId: "PERF_1_", runStartedAtMs: Date.UTC(2026, 11, 16, 9, 30) };
const SHAPE = { listType: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST", provenance: "SNL" };
const API_URL = "http://perf-api.example";
const TOKEN = randomBytes(16).toString("hex");

describe("splitLocations", () => {
  it("should keep the last courts free of publications", () => {
    // Act
    const split = splitLocations(["1", "2", "3", "4"], 2);

    // Assert
    expect(split).toEqual({ published: ["1", "2"], empty: ["3", "4"] });
  });

  it("should publish to every court when none are to be left empty", () => {
    // Act
    const split = splitLocations(["1", "2", "3"], 0);

    // Assert
    expect(split).toEqual({ published: ["1", "2", "3"], empty: [] });
  });

  it("should leave only the first court published when all but one are to be left empty", () => {
    // Act
    const split = splitLocations(["1", "2", "3"], 2);

    // Assert
    expect(split).toEqual({ published: ["1"], empty: ["2", "3"] });
  });

  it("should reject more empty courts than the run has locations", () => {
    // Act & Assert
    expect(() => splitLocations(["1", "2"], 3)).toThrow("--empty-locations (3) must be fewer than the run's 2 locations");
  });

  it("should reject leaving every court empty", () => {
    // Act & Assert
    expect(() => splitLocations(["1", "2"], 2)).toThrow("must be fewer than the run's 2 locations");
  });
});

describe("publishFixtures", () => {
  it("should publish one PUBLIC artefact per court for the run's first content date and record its id", async () => {
    // Arrange
    const publish = vi.fn(async (headers: Record<string, string>) => `artefact-${headers["x-court-id"]}`);

    // Act
    const artefacts = await publishFixtures(publish, RUN, ["501", "502"], SHAPE, "{}");

    // Assert
    expect(artefacts).toEqual([
      { artefactId: "artefact-501", locationId: "501" },
      { artefactId: "artefact-502", locationId: "502" }
    ]);
    const headers = publish.mock.calls.map(([sent]) => sent);
    expect(headers.map((sent) => sent["x-content-date"])).toEqual(["2026-12-16T00:00:00.000Z", "2026-12-16T00:00:00.000Z"]);
    expect(headers[0]).toEqual(
      expect.objectContaining({
        "x-list-type": "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
        "x-provenance": "SNL",
        "x-sensitivity": "PUBLIC",
        "x-display-from": "2026-12-16T09:30:00.000Z",
        "x-display-to": "2026-12-17T00:00:00.000Z",
        "x-source-artefact-id": "PERF_1_public-0"
      })
    );
  });

  it("should stop at the first failed publication", async () => {
    // Arrange
    const publish = vi.fn(async () => {
      throw new Error("POST /v1/publication for court 501 failed: 400 bad");
    });

    // Act
    const publishing = publishFixtures(publish, RUN, ["501", "502"], SHAPE, "{}");

    // Assert
    await expect(publishing).rejects.toThrow("failed: 400 bad");
    expect(publish).toHaveBeenCalledTimes(1);
  });
});

describe("publisher", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("should POST the body with the metadata headers and bearer token and return the artefact id", async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ artefactId: "abc-123" }), { status: 201 }));
    const publish = publisher(API_URL, TOKEN);

    // Act
    const artefactId = await publish({ "x-court-id": "501" }, '{"a":1}');

    // Assert
    expect(artefactId).toBe("abc-123");
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/v1/publication`, {
      method: "POST",
      headers: { "x-court-id": "501", Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: '{"a":1}'
    });
  });

  it("should fail with the court, status and body when the API does not create the artefact", async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response("Validation failed", { status: 400 }));
    const publish = publisher(API_URL, TOKEN);

    // Act
    const publishing = publish({ "x-court-id": "501" }, "{}");

    // Assert
    await expect(publishing).rejects.toThrow("POST /v1/publication for court 501 failed: 400 Validation failed");
  });

  it("should fail when the 201 response has no artefact id", async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response(JSON.stringify({}), { status: 201 }));
    const publish = publisher(API_URL, TOKEN);

    // Act
    const publishing = publish({ "x-court-id": "501" }, "{}");

    // Assert
    await expect(publishing).rejects.toThrow("returned no artefactId");
  });
});
