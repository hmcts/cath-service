import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMigrationUsers, isMigrationUsersSourceConfigured } from "./account-management.js";
import { getCachedAccessToken } from "./token-cache.js";

vi.mock("./token-cache.js", () => ({
  getCachedAccessToken: vi.fn()
}));

const ENV = {
  PIP_ACCOUNT_MANAGEMENT_URL: "https://pip-account-management.staging.platform.hmcts.net",
  PIP_ACCOUNT_MANAGEMENT_SCOPE: "api://account-management-app-id",
  AZURE_TENANT_ID: "tenant-id",
  PIP_API_CLIENT_ID: "client-id",
  PIP_API_CLIENT_SECRET: generateSecret()
};

const USERS = [
  {
    userId: "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a",
    provenanceUserId: "prov-1",
    email: "person@example.com",
    subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" }]
  },
  { provenanceUserId: "prov-2", subscriptions: null }
];

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

describe("account-management", () => {
  const originalEnv = process.env;
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, ...ENV };
    fetchSpy = vi.spyOn(globalThis, "fetch");
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "token", accessToken: "access-token" });
  });

  afterEach(() => {
    process.env = originalEnv;
    fetchSpy.mockRestore();
    consoleErrorSpy.mockRestore();
    consoleInfoSpy.mockRestore();
    vi.useRealTimers();
  });

  describe("isMigrationUsersSourceConfigured", () => {
    it("should return true when the URL, scope and client credentials are set", () => {
      // Act & Assert
      expect(isMigrationUsersSourceConfigured()).toBe(true);
    });

    it.each(Object.keys(ENV))("should return false when %s is missing", (name) => {
      // Arrange
      delete process.env[name];

      // Act & Assert
      expect(isMigrationUsersSourceConfigured()).toBe(false);
    });

    it("should return false when the URL is not a URL", () => {
      // Arrange
      process.env.PIP_ACCOUNT_MANAGEMENT_URL = "not a url";

      // Act & Assert
      expect(isMigrationUsersSourceConfigured()).toBe(false);
    });
  });

  describe("getMigrationUsers", () => {
    it("should return the users from a 200 and send the bearer token and date filter", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(jsonResponse(USERS));

      // Act
      const result = await getMigrationUsers({ lastSignedInDateFrom: "2026-01-01", lastSignedInDateTo: "2026-02-01" });

      // Assert
      expect(result).toEqual({ kind: "users", users: USERS });
      const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];
      expect(url.toString()).toBe(
        "https://pip-account-management.staging.platform.hmcts.net/migration-support/account?lastSignedInDateFrom=2026-01-01&lastSignedInDateTo=2026-02-01"
      );
      expect(init.headers).toEqual({ Authorization: "Bearer access-token", Accept: "application/json" });
      expect(getCachedAccessToken).toHaveBeenCalledWith(expect.objectContaining({ scope: "api://account-management-app-id/.default", clientId: "client-id" }));
    });

    it("should send no query string when no dates are given and log only status and counts", async () => {
      // Arrange
      process.env.PIP_ACCOUNT_MANAGEMENT_URL = "http://localhost:6969/";
      fetchSpy.mockResolvedValue(jsonResponse(USERS));

      // Act
      await getMigrationUsers({});

      // Assert
      expect(String(fetchSpy.mock.calls[0][0])).toBe("http://localhost:6969/migration-support/account");
      expect(consoleInfoSpy).toHaveBeenCalledWith("PIP migration users fetched: host=localhost status=200 users=2 subscriptions=1");
      expect(JSON.stringify(consoleInfoSpy.mock.calls)).not.toContain("person@example.com");
    });

    it("should return not-configured and send nothing when a setting is missing", async () => {
      // Arrange
      delete process.env.PIP_ACCOUNT_MANAGEMENT_SCOPE;

      // Act
      const result = await getMigrationUsers({});

      // Assert
      expect(result).toEqual({ kind: "not-configured" });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("should return an unexpected response for a 400 without retrying", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(jsonResponse({ error: "bad date" }, 400));

      // Act
      const result = await getMigrationUsers({ lastSignedInDateFrom: "2026-02-01" });

      // Assert
      expect(result).toEqual({ kind: "unexpected-response", status: 400 });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("2026-02-01");
    });

    it.each([401, 403])("should return unauthorised for a %s without retrying", async (status) => {
      // Arrange
      fetchSpy.mockResolvedValue(jsonResponse({}, status));

      // Act
      const result = await getMigrationUsers({});

      // Assert
      expect(result).toEqual({ kind: "unauthorised", status });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("should retry a 5xx with backoff and succeed", async () => {
      // Arrange
      vi.useFakeTimers();
      fetchSpy.mockResolvedValueOnce(jsonResponse({}, 503)).mockResolvedValueOnce(jsonResponse(USERS));

      // Act
      const pending = getMigrationUsers({});
      await vi.runAllTimersAsync();
      const result = await pending;

      // Assert
      expect(result).toEqual({ kind: "users", users: USERS });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it("should give up as unavailable after three 5xx responses", async () => {
      // Arrange
      vi.useFakeTimers();
      fetchSpy.mockImplementation(async () => jsonResponse({}, 500));

      // Act
      const pending = getMigrationUsers({});
      await vi.runAllTimersAsync();
      const result = await pending;

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "server-error" });
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it("should wait for the Retry-After of a 429 before retrying", async () => {
      // Arrange
      vi.useFakeTimers();
      fetchSpy.mockResolvedValueOnce(jsonResponse({}, 429, { "Retry-After": "5" })).mockResolvedValueOnce(jsonResponse(USERS));

      // Act
      const pending = getMigrationUsers({});
      await vi.advanceTimersByTimeAsync(4_999);
      const callsBeforeRetryAfter = fetchSpy.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1);
      const result = await pending;

      // Assert
      expect(callsBeforeRetryAfter).toBe(1);
      expect(result).toEqual({ kind: "users", users: USERS });
    });

    it("should retry a timeout and report it as unavailable when every attempt times out", async () => {
      // Arrange
      vi.useFakeTimers();
      const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
      fetchSpy.mockRejectedValue(timeout);

      // Act
      const pending = getMigrationUsers({});
      await vi.runAllTimersAsync();
      const result = await pending;

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "timeout" });
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it("should allow each background attempt two minutes", async () => {
      // Arrange
      const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
      fetchSpy.mockResolvedValue(jsonResponse(USERS));

      // Act
      await getMigrationUsers({});

      // Assert
      expect(timeoutSpy).toHaveBeenCalledWith(120_000);
      timeoutSpy.mockRestore();
    });

    it("should make one short attempt and not retry in interactive mode, so a web request fails fast", async () => {
      // Arrange
      const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
      const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
      fetchSpy.mockRejectedValue(timeout);

      // Act
      const result = await getMigrationUsers({}, "interactive");

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "timeout" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(timeoutSpy).toHaveBeenCalledWith(20_000);
      timeoutSpy.mockRestore();
    });

    it("should not retry a 5xx in interactive mode", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(jsonResponse({}, 503));

      // Act
      const result = await getMigrationUsers({}, "interactive");

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "server-error" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("should report a network error as unavailable", async () => {
      // Arrange
      vi.useFakeTimers();
      fetchSpy.mockRejectedValue(new TypeError("fetch failed"));

      // Act
      const pending = getMigrationUsers({});
      await vi.runAllTimersAsync();
      const result = await pending;

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "network-error" });
    });

    it("should return unavailable when no access token can be obtained", async () => {
      // Arrange
      vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "http-status", status: 400 });

      // Act
      const result = await getMigrationUsers({});

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "token-failure" });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("should treat a body that is not an array of users as an unexpected response", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(jsonResponse([{ email: "no-provenance-id@example.com" }]));

      // Act
      const result = await getMigrationUsers({});

      // Assert
      expect(result).toEqual({ kind: "unexpected-response", status: 200 });
    });

    it("should treat a body that is not JSON as an unexpected response", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(new Response("<html>", { status: 200 }));

      // Act
      const result = await getMigrationUsers({});

      // Assert
      expect(result).toEqual({ kind: "unexpected-response", status: 200 });
    });
  });
});

function generateSecret() {
  return randomBytes(16).toString("hex");
}
