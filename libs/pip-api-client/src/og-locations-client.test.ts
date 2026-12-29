import { randomBytes } from "node:crypto";
import { sendOutboundRequest } from "@hmcts/outbound-http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchOgLocationsCsv, isOgLocationsFetchConfigured } from "./og-locations-client.js";
import { getCachedAccessToken } from "./token-cache.js";

vi.mock("@hmcts/outbound-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/outbound-http")>();
  return {
    discardBody: actual.discardBody,
    readTextBody: actual.readTextBody,
    sendOutboundRequest: vi.fn()
  };
});

vi.mock("./token-cache.js", () => ({
  getCachedAccessToken: vi.fn()
}));

const ACCESS_TOKEN = generateSecret();
const CLIENT_SECRET = generateSecret();
const SECRET_BODY_VALUE = "Secret Court Name";
const BASE_URL = "https://pip-data-management.staging.platform.hmcts.net";
const REQUESTER_ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const CSV_BODY = `"P&I ID","COURT DESC"\n"1","${SECRET_BODY_VALUE}"\n`;

const CONFIG_ENV = {
  AZURE_TENANT_ID: "tenant-id",
  PIP_API_CLIENT_ID: "client-id",
  PIP_API_CLIENT_SECRET: CLIENT_SECRET,
  PIP_DATA_MANAGEMENT_SCOPE: "api://data-management-app-id",
  PIP_DATA_MANAGEMENT_URL: BASE_URL,
  PIP_REQUESTER_ID: REQUESTER_ID
};

function csvResponse(body: BodyInit, status = 200, headers: Record<string, string> = {}) {
  const response = new Response(body, { status, headers: { "Content-Type": "application/octet-stream", ...headers } });
  return { kind: "response" as const, status, response };
}

describe("og-locations-client", () => {
  const originalEnv = process.env;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, ...CONFIG_ENV };
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "token", accessToken: ACCESS_TOKEN });
    vi.mocked(sendOutboundRequest).mockResolvedValue(csvResponse(CSV_BODY));
  });

  afterEach(() => {
    process.env = originalEnv;
    consoleErrorSpy.mockRestore();
  });

  describe("isOgLocationsFetchConfigured", () => {
    it("should return true when the URL, scope, credentials and requester ID are present", () => {
      // Act & Assert
      expect(isOgLocationsFetchConfigured()).toBe(true);
    });

    it("should return false when the URL is missing", () => {
      // Arrange
      delete process.env.PIP_DATA_MANAGEMENT_URL;

      // Act & Assert
      expect(isOgLocationsFetchConfigured()).toBe(false);
    });

    it("should return false when the requester ID is missing", () => {
      // Arrange
      delete process.env.PIP_REQUESTER_ID;

      // Act & Assert
      expect(isOgLocationsFetchConfigured()).toBe(false);
    });
  });

  describe("fetchOgLocationsCsv", () => {
    it.each(Object.keys(CONFIG_ENV))("should return not-configured and send nothing when %s is missing", async (name) => {
      // Arrange
      delete process.env[name];

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "not-configured" });
      expect(getCachedAccessToken).not.toHaveBeenCalled();
      expect(sendOutboundRequest).not.toHaveBeenCalled();
    });

    it.each([
      ["blank", "   "],
      ["not a UUID", "not-a-uuid"],
      ["a UUID with extra text", `${REQUESTER_ID}x`]
    ])("should return not-configured and send nothing when the requester ID is %s", async (_label, requesterId) => {
      // Arrange
      process.env.PIP_REQUESTER_ID = requesterId;

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "not-configured" });
      expect(getCachedAccessToken).not.toHaveBeenCalled();
      expect(sendOutboundRequest).not.toHaveBeenCalled();
    });

    it.each([
      ["not a URL", "not a url"],
      ["not https", "http://pip-data-management.staging.platform.hmcts.net"],
      ["carrying credentials", `https://user:${generateSecret()}@pip-data-management.fixture.platform.hmcts.net`],
      ["carrying a query", "https://pip-data-management.staging.platform.hmcts.net?x=1"],
      ["not a data management host", "https://pip-account-management.staging.platform.hmcts.net"],
      ["not a PIP host", "https://example.com"]
    ])("should return not-configured when the URL is %s", async (_label, url) => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = url;
      process.env.PIP_ACCOUNT_MANAGEMENT_SCOPE = "api://account-management-app-id";

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "not-configured" });
      expect(sendOutboundRequest).not.toHaveBeenCalled();
    });

    it("should request a token for the data management scope and GET the locations CSV as the requester", async () => {
      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "ok", body: CSV_BODY });
      expect(getCachedAccessToken).toHaveBeenCalledWith({
        tokenUrl: "https://login.microsoftonline.com/tenant-id/oauth2/v2.0/token",
        clientId: "client-id",
        clientSecret: CLIENT_SECRET,
        scope: "api://data-management-app-id/.default"
      });
      expect(sendOutboundRequest).toHaveBeenCalledWith(`${BASE_URL}/locations/download/csv`, {
        method: "GET",
        headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, Accept: "text/csv, application/octet-stream", "x-requester-id": REQUESTER_ID }
      });
    });

    it("should send a requester ID with surrounding whitespace trimmed", async () => {
      // Arrange
      process.env.PIP_REQUESTER_ID = ` ${REQUESTER_ID} `;

      // Act
      await fetchOgLocationsCsv();

      // Assert
      expect(sendOutboundRequest).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ headers: expect.objectContaining({ "x-requester-id": REQUESTER_ID }) })
      );
    });

    it("should append the CSV path to a base URL with a trailing slash once", async () => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = `${BASE_URL}/`;

      // Act
      await fetchOgLocationsCsv();

      // Assert
      expect(sendOutboundRequest).toHaveBeenCalledWith(`${BASE_URL}/locations/download/csv`, expect.any(Object));
    });

    it("should return token-failure when no token is issued", async () => {
      // Arrange
      vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "http-status", status: 401 });

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "token-failure" });
      expect(sendOutboundRequest).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("stage=token reason=http-status-401"));
    });

    it("should return timeout when the request times out", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue({ kind: "timeout" });

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "timeout" });
    });

    it("should return network-error with the error code when OG cannot be reached", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue({ kind: "network-error", code: "ECONNREFUSED" });

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "network-error", code: "ECONNREFUSED" });
      expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("code=ECONNREFUSED"));
    });

    it("should return network-error when the URL is rejected by the outbound request", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue({ kind: "invalid-url" });

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "network-error", code: undefined });
    });

    it("should return http-status for a non-2xx response", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue(csvResponse(`{"error":"${SECRET_BODY_VALUE}"}`, 403));

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "http-status", status: 403 });
    });

    it("should return invalid-body when the response is not UTF-8 text", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue(csvResponse(new Uint8Array([0xff, 0xfe, 0xfd])));

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "invalid-body" });
      expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("stage=body reason=invalid-body"));
    });

    it("should return invalid-body without reading a response larger than the limit", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue(csvResponse(CSV_BODY, 200, { "Content-Length": String(6 * 1024 * 1024) }));

      // Act
      const result = await fetchOgLocationsCsv();

      // Assert
      expect(result).toEqual({ kind: "invalid-body" });
      expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("stage=body reason=too-large"));
    });

    it("should never log the response body, token or requester ID", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue(csvResponse(`${SECRET_BODY_VALUE}`, 401));

      // Act
      await fetchOgLocationsCsv();

      // Assert
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      const logged = consoleErrorSpy.mock.calls.flat().join(" ");
      expect(logged).toContain("host=pip-data-management.staging.platform.hmcts.net");
      expect(logged).not.toContain(SECRET_BODY_VALUE);
      expect(logged).not.toContain(ACCESS_TOKEN);
      expect(logged).not.toContain(REQUESTER_ID);
    });
  });
});

function generateSecret() {
  return randomBytes(16).toString("hex");
}
