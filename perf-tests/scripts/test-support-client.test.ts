import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testSupportClient } from "./test-support-client.js";

const API_URL = "http://perf-api.example";

describe("testSupportClient", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("should POST a JSON body to the test-support route and return the parsed response when the call succeeds", async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ locationId: 42 }), { status: 201 }));
    const api = testSupportClient(API_URL);

    // Act
    const result = await api<{ locationId: number }>("POST", "/locations", { name: "PERF_1_Court 1" });

    // Assert
    expect(result).toEqual({ locationId: 42 });
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/test-support/locations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "PERF_1_Court 1" })
    });
  });

  it("should send no body when none is given", async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ deleted: 3 }), { status: 200 }));
    const api = testSupportClient(API_URL);

    // Act
    await api("DELETE", "/cleanup?prefix=PERF_1_");

    // Assert
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/test-support/cleanup?prefix=PERF_1_`, expect.objectContaining({ method: "DELETE", body: undefined }));
  });

  it("should GET the test-support route without a body", async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response(JSON.stringify([{ regionId: 7, name: "North West" }]), { status: 200 }));
    const api = testSupportClient(API_URL);

    // Act
    const result = await api("GET", "/regions");

    // Assert
    expect(result).toEqual([{ regionId: 7, name: "North West" }]);
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/test-support/regions`, expect.objectContaining({ method: "GET", body: undefined }));
  });

  it("should throw with the method, route, status and response body when the call fails", async () => {
    // Arrange
    fetchMock.mockResolvedValue(new Response("Test support is disabled", { status: 404 }));
    const api = testSupportClient(API_URL);

    // Act
    const call = api("POST", "/users", { email: "PERF_1_1-1@example.com" });

    // Assert
    await expect(call).rejects.toThrow("POST /test-support/users failed: 404 Test support is disabled");
  });
});
