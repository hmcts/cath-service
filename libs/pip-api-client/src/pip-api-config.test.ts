import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPipApiUrl, readPipApiConfig } from "./pip-api-config.js";

const CREDENTIALS_ENV = {
  AZURE_TENANT_ID: "tenant-id",
  PIP_API_CLIENT_ID: "client-id",
  PIP_API_CLIENT_SECRET: "client-secret"
};
const DATA_MANAGEMENT_ENV = {
  ...CREDENTIALS_ENV,
  PIP_DATA_MANAGEMENT_URL: "https://pip-data-management.staging.platform.hmcts.net",
  PIP_DATA_MANAGEMENT_SCOPE: "api://data-management-app-id"
};

describe("pip-api-config", () => {
  const originalEnv = process.env;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    process.env = { ...originalEnv, ...DATA_MANAGEMENT_ENV };
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    consoleErrorSpy.mockRestore();
  });

  describe("readPipApiConfig", () => {
    it("should return the base URL, scope and credentials when all are set", () => {
      // Act
      const config = readPipApiConfig("DATA_MANAGEMENT");

      // Assert
      expect(config?.baseUrl.href).toBe("https://pip-data-management.staging.platform.hmcts.net/");
      expect(config?.scope).toBe("api://data-management-app-id");
      expect(config?.credentials).toEqual({
        tokenUrl: "https://login.microsoftonline.com/tenant-id/oauth2/v2.0/token",
        clientId: "client-id",
        clientSecret: "client-secret"
      });
    });

    it("should read the account management variables for the account management API", () => {
      // Arrange
      process.env.PIP_ACCOUNT_MANAGEMENT_URL = "https://pip-account-management.staging.platform.hmcts.net";
      process.env.PIP_ACCOUNT_MANAGEMENT_SCOPE = "api://account-management-app-id";

      // Act
      const config = readPipApiConfig("ACCOUNT_MANAGEMENT");

      // Assert
      expect(config?.baseUrl.hostname).toBe("pip-account-management.staging.platform.hmcts.net");
      expect(config?.scope).toBe("api://account-management-app-id");
    });

    it.each(["PIP_DATA_MANAGEMENT_URL", "PIP_DATA_MANAGEMENT_SCOPE", "AZURE_TENANT_ID", "PIP_API_CLIENT_ID", "PIP_API_CLIENT_SECRET"])(
      "should return undefined when %s is missing",
      (name) => {
        // Arrange
        delete process.env[name];

        // Act & Assert
        expect(readPipApiConfig("DATA_MANAGEMENT")).toBeUndefined();
      }
    );

    it.each([
      ["an environment host", "https://pip-data-management.test.platform.hmcts.net"],
      ["the PROD host, which has no environment segment", "https://pip-data-management.platform.hmcts.net"],
      ["a host in upper case", "https://PIP-DATA-MANAGEMENT.staging.platform.hmcts.net"],
      ["a local stub over HTTP", "http://localhost:8090"],
      ["a local stub on 127.0.0.1", "http://127.0.0.1:8090"],
      ["a local stub on IPv6 loopback", "http://[::1]:8090"],
      ["a base path", "https://pip-data-management.staging.platform.hmcts.net/base/"]
    ])("should accept %s", (_label, url) => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = url;

      // Act & Assert
      expect(readPipApiConfig("DATA_MANAGEMENT")).toBeDefined();
    });

    it.each([
      ["not a URL", "not a url"],
      ["plain HTTP to a PIP host", "http://pip-data-management.staging.platform.hmcts.net"],
      ["another PIP API's host", "https://pip-account-management.staging.platform.hmcts.net"],
      ["a host that only starts with the prefix", "https://pip-data-managementx.staging.platform.hmcts.net"],
      ["a host with two environment segments", "https://pip-data-management.a.b.platform.hmcts.net"],
      ["a host outside platform.hmcts.net", "https://pip-data-management.staging.example.com"],
      ["a non-PIP host", "https://example.com"],
      ["a URL carrying credentials", "https://user:pass@pip-data-management.staging.platform.hmcts.net"],
      ["a URL carrying a query", "https://pip-data-management.staging.platform.hmcts.net?x=1"],
      ["an FTP URL to loopback", "ftp://localhost:8090"]
    ])("should return undefined for %s", (_label, url) => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = url;

      // Act & Assert
      expect(readPipApiConfig("DATA_MANAGEMENT")).toBeUndefined();
    });

    it("should log the rejected host but not the credentials in the URL", () => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = "https://user:secret-pass@example.com";

      // Act
      readPipApiConfig("DATA_MANAGEMENT");

      // Assert
      const logged = consoleErrorSpy.mock.calls.flat().join(" ");
      expect(logged).toContain("PIP_DATA_MANAGEMENT_URL");
      expect(logged).toContain("host=example.com");
      expect(logged).not.toContain("secret-pass");
    });

    it("should not send the account management token to an arbitrary host", () => {
      // Arrange
      process.env.PIP_ACCOUNT_MANAGEMENT_URL = "http://example.com";
      process.env.PIP_ACCOUNT_MANAGEMENT_SCOPE = "api://account-management-app-id";

      // Act & Assert
      expect(readPipApiConfig("ACCOUNT_MANAGEMENT")).toBeUndefined();
    });
  });

  describe("buildPipApiUrl", () => {
    it.each([
      ["no path", "https://pip-data-management.staging.platform.hmcts.net", "https://pip-data-management.staging.platform.hmcts.net/locations"],
      ["a trailing slash", "https://pip-data-management.staging.platform.hmcts.net/", "https://pip-data-management.staging.platform.hmcts.net/locations"],
      ["a base path", "https://pip-data-management.staging.platform.hmcts.net/base//", "https://pip-data-management.staging.platform.hmcts.net/base/locations"]
    ])("should append the path once to a base URL with %s", (_label, baseUrl, expected) => {
      // Act & Assert
      expect(buildPipApiUrl(new URL(baseUrl), "/locations").href).toBe(expected);
    });
  });
});
