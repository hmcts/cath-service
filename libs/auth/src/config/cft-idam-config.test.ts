import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCftIdamConfig, isCftIdamConfigured } from "./cft-idam-config.js";

vi.mock("config", () => ({
  default: {
    get: vi.fn()
  }
}));

const CLIENT_SECRET = randomBytes(16).toString("hex");

describe("CFT IDAM Configuration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    delete process.env.CFT_IDAM_URL;
    delete process.env.CFT_IDAM_CLIENT_SECRET;
    delete process.env.CFT_IDAM_SCOPE;
    delete process.env.BASE_URL;
    delete process.env.ENABLE_CFT_IDAM;
  });

  describe("getCftIdamConfig", () => {
    it("should return configuration from environment variables", () => {
      process.env.CFT_IDAM_URL = "https://hmcts-access.aat.platform.hmcts.net";
      process.env.CFT_IDAM_CLIENT_SECRET = CLIENT_SECRET;
      process.env.BASE_URL = "https://example.com";

      const config = getCftIdamConfig();

      expect(config).toEqual({
        cftIdamUrl: "https://hmcts-access.aat.platform.hmcts.net",
        baseUrl: "https://example.com",
        clientId: "app-cath-frontend",
        clientSecret: CLIENT_SECRET,
        redirectUri: "https://example.com/cft-login/return",
        scope: "openid profile roles",
        authorizationEndpoint: "https://hmcts-access.aat.platform.hmcts.net/o/authorize",
        tokenEndpoint: "https://hmcts-access.aat.platform.hmcts.net/o/token",
        endSessionEndpoint: "https://hmcts-access.aat.platform.hmcts.net/o/endSession"
      });
    });

    it("should use custom scope from CFT_IDAM_SCOPE env var", () => {
      process.env.CFT_IDAM_URL = "https://hmcts-access.aat.platform.hmcts.net";
      process.env.CFT_IDAM_SCOPE = "openid profile";

      const config = getCftIdamConfig();

      expect(config.scope).toBe("openid profile");
    });

    it("should default scope to openid profile roles when CFT_IDAM_SCOPE not set", () => {
      process.env.CFT_IDAM_URL = "https://hmcts-access.aat.platform.hmcts.net";

      const config = getCftIdamConfig();

      expect(config.scope).toBe("openid profile roles");
    });

    it("should use default BASE_URL when not provided", () => {
      process.env.CFT_IDAM_URL = "https://hmcts-access.aat.platform.hmcts.net";

      const config = getCftIdamConfig();

      expect(config.redirectUri).toBe("https://localhost:8080/cft-login/return");
    });

    it("should construct correct endpoint URLs", () => {
      process.env.CFT_IDAM_URL = "https://idam.example.com";

      const config = getCftIdamConfig();

      expect(config.authorizationEndpoint).toBe("https://idam.example.com/o/authorize");
      expect(config.tokenEndpoint).toBe("https://idam.example.com/o/token");
      expect(config.endSessionEndpoint).toBe("https://idam.example.com/o/endSession");
    });
  });

  describe("isCftIdamConfigured", () => {
    it("should return false in development without ENABLE_CFT_IDAM flag", () => {
      process.env.NODE_ENV = "development";
      process.env.CFT_IDAM_URL = "https://idam.example.com";
      process.env.CFT_IDAM_CLIENT_SECRET = CLIENT_SECRET;

      expect(isCftIdamConfigured()).toBe(false);
    });

    it("should return true in development with ENABLE_CFT_IDAM flag", () => {
      process.env.NODE_ENV = "development";
      process.env.ENABLE_CFT_IDAM = "true";
      process.env.CFT_IDAM_URL = "https://idam.example.com";
      process.env.CFT_IDAM_CLIENT_SECRET = CLIENT_SECRET;

      expect(isCftIdamConfigured()).toBe(true);
    });

    it("should return true when all required config is present", () => {
      process.env.NODE_ENV = "production";
      process.env.CFT_IDAM_URL = "https://idam.example.com";
      process.env.CFT_IDAM_CLIENT_SECRET = CLIENT_SECRET;

      expect(isCftIdamConfigured()).toBe(true);
    });

    it("should return false when CFT_IDAM_URL is missing", () => {
      process.env.NODE_ENV = "production";
      process.env.CFT_IDAM_CLIENT_SECRET = CLIENT_SECRET;

      expect(isCftIdamConfigured()).toBe(false);
    });

    it("should return false when CFT_IDAM_CLIENT_SECRET is missing", () => {
      process.env.NODE_ENV = "production";
      process.env.CFT_IDAM_URL = "https://idam.example.com";

      expect(isCftIdamConfigured()).toBe(false);
    });
  });
});
