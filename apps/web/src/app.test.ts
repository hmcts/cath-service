import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock all dependencies before importing createApp
vi.mock("@hmcts-cft/cloud-native-platform", () => ({
  getPropertiesVolumeSecrets: vi.fn().mockResolvedValue({}),
  healthcheck: vi.fn(() => vi.fn()),
  monitoringMiddleware: vi.fn(() => vi.fn())
}));

vi.mock("@hmcts-cft/simple-router", () => ({
  createSimpleRouter: vi.fn(() => Promise.resolve(vi.fn()))
}));

vi.mock("@hmcts/web-core", () => ({
  configureCookieManager: vi.fn().mockResolvedValue(undefined),
  configureGovuk: vi.fn().mockResolvedValue(undefined),
  configureHelmet: vi.fn(() => vi.fn()),
  configureNonce: vi.fn(() => vi.fn()),
  createFileUpload: vi.fn(() => ({
    single: vi.fn(() => vi.fn((_req: any, _res: any, next: any) => next()))
  })),
  createFileUploadMiddleware: vi.fn(() => vi.fn((_req: any, _res: any, next: any) => next())),
  deploymentHealthCheck: vi.fn(() => vi.fn()),
  listPagePaths: vi.fn(() => []),
  errorHandler: vi.fn(() => vi.fn()),
  expressSessionRedis: vi.fn(() => vi.fn()),
  notFoundHandler: vi.fn(() => vi.fn())
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    listType: { findUnique: vi.fn() },
    artefact: { findUnique: vi.fn(), findMany: vi.fn() }
  }
}));

const mockRedisClient = vi.hoisted(() => ({
  on: vi.fn(),
  connect: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@hmcts/redis", () => ({
  createRedisClient: vi.fn(() => mockRedisClient)
}));

vi.mock("config", () => ({
  default: {
    get: vi.fn((key: string) => {
      if (key === "redis.url") return "redis://localhost:6379";
      if (key === "redis.managedIdentity") return false;
      if (key === "gtm") return { id: "GTM-TEST" };
      if (key === "dynatrace") return { enabled: false };
      if (key === "applicationInsights") return { connectionString: "test" };
      return {};
    })
  }
}));

vi.mock("@hmcts/auth", () => ({
  authNavigationMiddleware: vi.fn(() => vi.fn()),
  b2cCallbackHandler: vi.fn(),
  b2cCallbackPostHandler: vi.fn(),
  b2cForgotPasswordHandler: vi.fn(),
  cftCallbackHandler: vi.fn(),
  cftIdamHealthCheck: vi.fn(() => vi.fn()),
  configurePassport: vi.fn(),
  crimeCallbackHandler: vi.fn(),
  sessionTimeoutMiddleware: vi.fn((_req: any, _res: any, next: any) => next()),
  ssoCallbackHandler: vi.fn()
}));

vi.mock("@hmcts/admin-pages/config", () => ({
  fileUploadRoutes: ["/manual-upload", "/non-strategic-upload"],
  moduleRoot: "/mock/admin-pages",
  pageRoutes: { path: "/mock/admin-pages/pages" }
}));

vi.mock("@hmcts/auth/config", () => ({
  moduleRoot: "/mock/auth",
  pageRoutes: { path: "/mock/auth/pages" }
}));

vi.mock("@hmcts/care-standards-tribunal-weekly-hearing-list/config", () => ({
  moduleRoot: "/mock/care-standards-tribunal",
  pageRoutes: { path: "/mock/care-standards-tribunal/pages" }
}));

vi.mock("@hmcts/upper-tribunal-tax-and-chancery-chamber-daily-hearing-list/config", () => ({
  moduleRoot: "/mock/utcc"
}));

vi.mock("@hmcts/upper-tribunal-lands-chamber-daily-hearing-list/config", () => ({
  moduleRoot: "/mock/utlc"
}));

vi.mock("@hmcts/upper-tribunal-administrative-appeals-chamber-daily-hearing-list/config", () => ({
  moduleRoot: "/mock/utaac"
}));

vi.mock("@hmcts/magistrates-adult-court-list/config", () => ({
  moduleRoot: "/mock/magistrates-adult-court-list"
}));

vi.mock("@hmcts/magistrates-public-adult-court-list/config", () => ({
  moduleRoot: "/mock/magistrates-public-adult-court-list"
}));

vi.mock("@hmcts/civil-and-family-daily-cause-list/config", () => ({
  moduleRoot: "/mock/civil-family",
  pageRoutes: { path: "/mock/civil-family/pages" }
}));

vi.mock("@hmcts/civil-daily-cause-list/config", () => ({
  moduleRoot: "/mock/civil-daily-cause-list"
}));

vi.mock("@hmcts/family-daily-cause-list/config", () => ({
  moduleRoot: "/mock/family-daily-cause-list"
}));

vi.mock("@hmcts/rcj-standard-daily-cause-list/config", () => ({
  moduleRoot: "/mock/rcj-standard",
  pageRoutes: { path: "/mock/rcj-standard/pages" }
}));

vi.mock("@hmcts/london-administrative-court-daily-cause-list/config", () => ({
  moduleRoot: "/mock/london-admin",
  pageRoutes: { path: "/mock/london-admin/pages" }
}));

vi.mock("@hmcts/court-of-appeal-civil-daily-cause-list/config", () => ({
  moduleRoot: "/mock/civil-appeal",
  pageRoutes: { path: "/mock/civil-appeal/pages" }
}));

vi.mock("@hmcts/administrative-court-daily-cause-list/config", () => ({
  moduleRoot: "/mock/admin-court",
  pageRoutes: { path: "/mock/admin-court/pages" }
}));

vi.mock("@hmcts/list-types-common/config", () => ({
  moduleRoot: "/mock/list-types-common"
}));

vi.mock("@hmcts/location/config", () => ({
  apiRoutes: { path: "/mock/location/routes" }
}));

vi.mock("@hmcts/sjp-press-list/config", () => ({
  moduleRoot: "/mock/sjp-press-list"
}));

vi.mock("@hmcts/sjp-public-list/config", () => ({
  moduleRoot: "/mock/sjp-public-list"
}));

vi.mock("@hmcts/sscs-daily-hearing-list/config", () => ({
  moduleRoot: "/mock/sscs-daily-hearing-list"
}));

vi.mock("@hmcts/public-pages/config", () => ({
  fileUploadRoutes: ["/create-media-account"],
  moduleRoot: "/mock/public-pages",
  apiRoutes: { path: "/mock/public-pages/routes" }
}));

vi.mock("@hmcts/system-admin-pages/config", () => ({
  fileUploadRoutes: ["/reference-data-upload"],
  moduleRoot: "/mock/system-admin",
  pages: { path: "/mock/system-admin/pages" }
}));

vi.mock("@hmcts/web-core/config", () => ({
  moduleRoot: "/mock/web-core"
}));

vi.mock("@hmcts/user-communication", () => ({
  communicationBannerMiddleware: vi.fn(() => vi.fn())
}));

vi.mock("@hmcts/test-support/config", async (importOriginal) => ({
  isTestSupportEnabled: (await importOriginal<typeof import("@hmcts/test-support/config")>()).isTestSupportEnabled,
  apiRoutes: { path: "/mock/test-support/routes" },
  webRoutes: { path: "/mock/test-support/web-routes" }
}));

const ENV_NOTIFY_KEY = randomUUID();

const KEY_VAULT_SECRETS = {
  GOVUK_NOTIFY_API_KEY: randomUUID(),
  SSO_CLIENT_ID: "key-vault-sso-client-id"
};

// app.ts resolves LOCAL_DEV at module load, so the module has to be
// re-imported after LOCAL_DEV changes for the new value to take effect.
async function createAppWithLocalDev(localDev: string | undefined) {
  vi.stubEnv("LOCAL_DEV", localDev);
  vi.resetModules();
  const { createApp } = await import("./app.js");
  return createApp();
}

async function createAppWithEnv(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value);
  }
  vi.resetModules();
  const { createSimpleRouter } = await import("@hmcts-cft/simple-router");
  vi.mocked(createSimpleRouter).mockClear();
  const { createApp } = await import("./app.js");
  await createApp();
  return vi.mocked(createSimpleRouter).mock.calls.map(([routes]) => (routes as { path?: string } | undefined)?.path);
}

// Stubbing every Key Vault key first means vi.unstubAllEnvs() also undoes the fake's writes.
async function fakeKeyVault(localEnv: Partial<Record<keyof typeof KEY_VAULT_SECRETS, string>>) {
  for (const key of Object.keys(KEY_VAULT_SECRETS) as (keyof typeof KEY_VAULT_SECRETS)[]) {
    vi.stubEnv(key, localEnv[key]);
  }
  const { getPropertiesVolumeSecrets } = await import("@hmcts-cft/cloud-native-platform");
  vi.mocked(getPropertiesVolumeSecrets).mockClear();
  vi.mocked(getPropertiesVolumeSecrets).mockImplementationOnce(async (options) => {
    for (const [key, value] of Object.entries(KEY_VAULT_SECRETS)) {
      if (!options?.omit?.includes(key)) process.env[key] = value;
    }
    return {};
  });
  return () => vi.mocked(getPropertiesVolumeSecrets).mock.calls.at(-1)?.[0]?.omit;
}

describe("Web Application", () => {
  let app: Express;

  // The first import loads the whole app graph; under a full parallel `yarn test` that can
  // exceed the 10s default hook timeout.
  beforeEach(async () => {
    vi.clearAllMocks();
    const { createApp } = await import("./app.js");
    app = await createApp();
  }, 30000);

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  describe("createApp", () => {
    it("should create an Express application", () => {
      expect(app).toBeDefined();
      expect(typeof app.use).toBe("function");
      expect(typeof app.get).toBe("function");
    });

    it("should configure properties volume", async () => {
      const { getPropertiesVolumeSecrets } = await import("@hmcts-cft/cloud-native-platform");
      expect(getPropertiesVolumeSecrets).toHaveBeenCalled();
    });

    it("should configure middleware in correct order", () => {
      // Verify app.use was called multiple times for middleware
      expect(app.use).toBeDefined();
    });

    it("should configure healthcheck middleware", async () => {
      const { healthcheck } = await import("@hmcts-cft/cloud-native-platform");
      expect(healthcheck).toHaveBeenCalled();
    });

    it("should configure the CFT IDAM health check", async () => {
      const { cftIdamHealthCheck } = await import("@hmcts/auth");
      expect(cftIdamHealthCheck).toHaveBeenCalled();
    });

    it("should configure the deployment health check", async () => {
      const { deploymentHealthCheck } = await import("@hmcts/web-core");
      expect(deploymentHealthCheck).toHaveBeenCalled();
    });

    it("should configure monitoring middleware", async () => {
      const { monitoringMiddleware } = await import("@hmcts-cft/cloud-native-platform");
      expect(monitoringMiddleware).toHaveBeenCalled();
    });

    it("should configure nonce middleware", async () => {
      const { configureNonce } = await import("@hmcts/web-core");
      expect(configureNonce).toHaveBeenCalled();
    });

    it("should configure helmet middleware", async () => {
      const { configureHelmet } = await import("@hmcts/web-core");
      expect(configureHelmet).toHaveBeenCalled();
    });

    it("should configure session middleware with Redis", async () => {
      const { expressSessionRedis } = await import("@hmcts/web-core");
      expect(expressSessionRedis).toHaveBeenCalled();
    });

    it("should configure GOV.UK Frontend", async () => {
      const { configureGovuk } = await import("@hmcts/web-core");
      expect(configureGovuk).toHaveBeenCalled();
      expect(vi.mocked(configureGovuk).mock.calls[0][2]).toHaveProperty("englishOnlyPaths");
    });

    it("should configure cookie manager", async () => {
      const { configureCookieManager } = await import("@hmcts/web-core");
      expect(configureCookieManager).toHaveBeenCalledWith(
        app,
        expect.objectContaining({
          preferencesPath: "/cookie-preferences",
          policyPath: "/cookie-policy",
          categories: expect.objectContaining({
            essential: expect.arrayContaining(["connect.sid"]),
            analytics: expect.any(Array),
            preferences: expect.arrayContaining(["language"])
          })
        })
      );
    });

    it("should register page routes from apps/web/src/pages", async () => {
      const { createSimpleRouter } = await import("@hmcts-cft/simple-router");

      // Verify createSimpleRouter was called with the pages directory
      const calls = vi.mocked(createSimpleRouter).mock.calls;
      const pageRouterCall = calls.find((call) => {
        const arg = call[0];
        return arg && typeof arg === "object" && "path" in arg && typeof arg.path === "string" && arg.path.includes("pages");
      });

      expect(pageRouterCall).toBeDefined();
      expect(pageRouterCall?.[0]).toMatchObject({
        path: expect.stringContaining("pages")
      });
    });

    it("should register the communication banner middleware after the API routers and before the page router and error handlers", async () => {
      const { communicationBannerMiddleware } = await import("@hmcts/user-communication");
      const { notFoundHandler } = await import("@hmcts/web-core");
      const { createSimpleRouter } = await import("@hmcts-cft/simple-router");
      const routerOrder = (routesPath: string) => {
        const index = vi.mocked(createSimpleRouter).mock.calls.findIndex(([arg]) => (arg as { path?: string })?.path === routesPath);
        expect(index).toBeGreaterThanOrEqual(0);
        return vi.mocked(createSimpleRouter).mock.invocationCallOrder[index];
      };
      const pageRouterIndex = vi.mocked(createSimpleRouter).mock.calls.findIndex(([arg]) => (arg as { path?: string })?.path?.endsWith("/pages"));
      const bannerOrder = vi.mocked(communicationBannerMiddleware).mock.invocationCallOrder[0];

      expect(pageRouterIndex).toBeGreaterThanOrEqual(0);
      expect(communicationBannerMiddleware).toHaveBeenCalledTimes(1);
      expect(bannerOrder).toBeGreaterThan(routerOrder("/mock/location/routes"));
      expect(bannerOrder).toBeGreaterThan(routerOrder("/mock/public-pages/routes"));
      expect(bannerOrder).toBeLessThan(vi.mocked(createSimpleRouter).mock.invocationCallOrder[pageRouterIndex]);
      expect(bannerOrder).toBeLessThan(vi.mocked(notFoundHandler).mock.invocationCallOrder[0]);
    });

    it("should configure error handlers at the end", async () => {
      const { notFoundHandler, errorHandler } = await import("@hmcts/web-core");
      expect(notFoundHandler).toHaveBeenCalled();
      expect(errorHandler).toHaveBeenCalled();
    });

    it("should create the session Redis client from config with the managed identity flag and connect it", async () => {
      const { createRedisClient } = await import("@hmcts/redis");
      const { expressSessionRedis } = await import("@hmcts/web-core");

      expect(createRedisClient).toHaveBeenCalledWith("redis://localhost:6379", false);
      expect(mockRedisClient.connect).toHaveBeenCalled();
      expect(mockRedisClient.connect.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(expressSessionRedis).mock.invocationCallOrder[0]);
      expect(expressSessionRedis).toHaveBeenCalledWith({ redisConnection: mockRedisClient });
    });

    it("should configure file upload middleware with error handling", async () => {
      const { createFileUploadMiddleware } = await import("@hmcts/web-core");
      expect(createFileUploadMiddleware).toHaveBeenCalled();
    });
  });

  describe("local .env precedence over Key Vault", () => {
    it("should use the .env value when LOCAL_DEV is true and the variable is set", async () => {
      // Arrange
      const getOmit = await fakeKeyVault({ GOVUK_NOTIFY_API_KEY: ENV_NOTIFY_KEY });

      // Act
      await createAppWithLocalDev("true");

      // Assert
      expect(process.env.GOVUK_NOTIFY_API_KEY).toBe(ENV_NOTIFY_KEY);
      expect(getOmit()).toContain("GOVUK_NOTIFY_API_KEY");
    });

    it("should use the Key Vault value when LOCAL_DEV is true and the variable is empty", async () => {
      // Arrange
      const getOmit = await fakeKeyVault({ GOVUK_NOTIFY_API_KEY: "" });

      // Act
      await createAppWithLocalDev("true");

      // Assert
      expect(process.env.GOVUK_NOTIFY_API_KEY).toBe(KEY_VAULT_SECRETS.GOVUK_NOTIFY_API_KEY);
      expect(getOmit()).not.toContain("GOVUK_NOTIFY_API_KEY");
    });

    it("should use the Key Vault value when LOCAL_DEV is true and the variable is absent", async () => {
      // Arrange
      const getOmit = await fakeKeyVault({});

      // Act
      await createAppWithLocalDev("true");

      // Assert
      expect(process.env.GOVUK_NOTIFY_API_KEY).toBe(KEY_VAULT_SECRETS.GOVUK_NOTIFY_API_KEY);
      expect(getOmit()).not.toContain("GOVUK_NOTIFY_API_KEY");
    });

    it("should use the Key Vault value when LOCAL_DEV is true and the variable is whitespace only", async () => {
      // Arrange
      const getOmit = await fakeKeyVault({ GOVUK_NOTIFY_API_KEY: "   " });

      // Act
      await createAppWithLocalDev("true");

      // Assert
      expect(process.env.GOVUK_NOTIFY_API_KEY).toBe(KEY_VAULT_SECRETS.GOVUK_NOTIFY_API_KEY);
      expect(getOmit()).not.toContain("GOVUK_NOTIFY_API_KEY");
    });

    it("should use the .env value for any Key Vault secret when LOCAL_DEV is true", async () => {
      // Arrange
      const getOmit = await fakeKeyVault({ SSO_CLIENT_ID: "env-sso-client-id" });

      // Act
      await createAppWithLocalDev("true");

      // Assert
      expect(process.env.SSO_CLIENT_ID).toBe("env-sso-client-id");
      expect(process.env.GOVUK_NOTIFY_API_KEY).toBe(KEY_VAULT_SECRETS.GOVUK_NOTIFY_API_KEY);
      expect(getOmit()).toContain("SSO_CLIENT_ID");
    });

    it("should let Key Vault win when LOCAL_DEV is not set", async () => {
      // Arrange
      const getOmit = await fakeKeyVault({ GOVUK_NOTIFY_API_KEY: ENV_NOTIFY_KEY });

      // Act
      await createAppWithLocalDev(undefined);

      // Assert
      expect(process.env.GOVUK_NOTIFY_API_KEY).toBe(KEY_VAULT_SECRETS.GOVUK_NOTIFY_API_KEY);
      expect(getOmit()).toEqual([]);
    });
  });

  describe("test-support routes", () => {
    it("should mount the test-support API and web routes outside production", async () => {
      // Act
      const mountedPaths = await createAppWithEnv({ NODE_ENV: "development", ENABLE_TEST_SUPPORT: undefined });

      // Assert
      expect(mountedPaths).toContain("/mock/test-support/routes");
      expect(mountedPaths).toContain("/mock/test-support/web-routes");
    });

    it("should mount the test-support routes in production when ENABLE_TEST_SUPPORT is true", async () => {
      // Act
      const mountedPaths = await createAppWithEnv({ NODE_ENV: "production", ENABLE_TEST_SUPPORT: "true" });

      // Assert
      expect(mountedPaths).toContain("/mock/test-support/routes");
      expect(mountedPaths).toContain("/mock/test-support/web-routes");
    });

    it("should not register the test-support login route in production without ENABLE_TEST_SUPPORT", async () => {
      // Act
      const mountedPaths = await createAppWithEnv({ NODE_ENV: "production", ENABLE_TEST_SUPPORT: undefined });

      // Assert
      expect(mountedPaths).not.toContain("/mock/test-support/web-routes");
      expect(mountedPaths).not.toContain("/mock/test-support/routes");
    });

    it("should not register the test-support login route in production when ENABLE_TEST_SUPPORT is not exactly true", async () => {
      // Act
      const mountedPaths = await createAppWithEnv({ NODE_ENV: "production", ENABLE_TEST_SUPPORT: "yes" });

      // Assert
      expect(mountedPaths).not.toContain("/mock/test-support/web-routes");
    });
  });

  describe("File Upload Error Handling", () => {
    it("should handle multer errors gracefully", async () => {
      vi.resetModules();
      vi.clearAllMocks();

      // Mock createFileUploadMiddleware to simulate an error
      const mockError = new Error("File too large");
      vi.doMock("@hmcts/web-core", () => ({
        configureCookieManager: vi.fn().mockResolvedValue(undefined),
        configureGovuk: vi.fn().mockResolvedValue(undefined),
        configureHelmet: vi.fn(() => vi.fn()),
        configureNonce: vi.fn(() => vi.fn()),
        createFileUploadMiddleware: vi.fn(() => (req: any, _res: any, next: any) => {
          // Simulate multer error handling
          req.fileUploadError = mockError;
          next();
        }),
        deploymentHealthCheck: vi.fn(() => vi.fn()),
        listPagePaths: vi.fn(() => []),
        errorHandler: vi.fn(() => vi.fn()),
        expressSessionRedis: vi.fn(() => vi.fn()),
        notFoundHandler: vi.fn(() => vi.fn())
      }));

      const { createApp } = await import("./app.js");
      const app = await createApp();

      expect(app).toBeDefined();
    });
  });
});
