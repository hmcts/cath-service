import { randomBytes } from "node:crypto";
import { requestAccessToken } from "@hmcts/outbound-http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCachedAccessToken } from "./token-cache.js";

vi.mock("@hmcts/outbound-http", () => ({
  requestAccessToken: vi.fn()
}));

const NOW = new Date("2026-11-30T12:00:00Z").getTime();
const CLIENT_SECRET = randomBytes(16).toString("hex");

// The cache is module state, so each test uses its own client ID to get its own cache entry
let testNumber = 0;
let CONFIG: { tokenUrl: string; clientId: string; clientSecret: string; scope: string };
function jwtExpiringIn(seconds: number): string {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(NOW / 1000) + seconds })).toString("base64url");
  return `header.${payload}.signature`;
}

describe("getCachedAccessToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    testNumber++;
    CONFIG = { tokenUrl: "https://login.example/token", clientId: `client-${testNumber}`, clientSecret: CLIENT_SECRET, scope: "api://account/.default" };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should reuse the token until 60 seconds before it expires", async () => {
    // Arrange
    const token = jwtExpiringIn(3600);
    vi.mocked(requestAccessToken).mockResolvedValue({ kind: "token", accessToken: token });

    // Act
    await getCachedAccessToken(CONFIG);
    vi.setSystemTime(NOW + (3600 - 61) * 1000);
    const second = await getCachedAccessToken(CONFIG);

    // Assert
    expect(second).toEqual({ kind: "token", accessToken: token });
    expect(requestAccessToken).toHaveBeenCalledTimes(1);
  });

  it("should request a new token once inside the 60 second refresh window", async () => {
    // Arrange
    vi.mocked(requestAccessToken).mockResolvedValue({ kind: "token", accessToken: jwtExpiringIn(3600) });

    // Act
    await getCachedAccessToken(CONFIG);
    vi.setSystemTime(NOW + (3600 - 60) * 1000);
    await getCachedAccessToken(CONFIG);

    // Assert
    expect(requestAccessToken).toHaveBeenCalledTimes(2);
  });

  it("should cache a token that is not a JWT for the fallback lifetime", async () => {
    // Arrange
    vi.mocked(requestAccessToken).mockResolvedValue({ kind: "token", accessToken: "opaque-token" });

    // Act
    await getCachedAccessToken(CONFIG);
    vi.setSystemTime(NOW + 3 * 60_000);
    await getCachedAccessToken(CONFIG);
    vi.setSystemTime(NOW + 4 * 60_000);
    await getCachedAccessToken(CONFIG);

    // Assert
    expect(requestAccessToken).toHaveBeenCalledTimes(2);
  });

  it("should not cache a failed token request", async () => {
    // Arrange
    vi.mocked(requestAccessToken).mockResolvedValueOnce({ kind: "http-status", status: 401 }).mockResolvedValueOnce({ kind: "token", accessToken: "opaque" });

    // Act
    const first = await getCachedAccessToken(CONFIG);
    const second = await getCachedAccessToken(CONFIG);

    // Assert
    expect(first).toEqual({ kind: "http-status", status: 401 });
    expect(second).toEqual({ kind: "token", accessToken: "opaque" });
    expect(requestAccessToken).toHaveBeenCalledTimes(2);
  });

  it("should keep a separate token per scope", async () => {
    // Arrange
    vi.mocked(requestAccessToken).mockResolvedValue({ kind: "token", accessToken: jwtExpiringIn(3600) });

    // Act
    await getCachedAccessToken(CONFIG);
    await getCachedAccessToken({ ...CONFIG, scope: "api://data/.default" });

    // Assert
    expect(requestAccessToken).toHaveBeenCalledTimes(2);
  });
});
