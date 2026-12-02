import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isTestDataCleanupEnabled, requireTestDataCleanupEnabled } from "./require-test-data-cleanup-enabled-middleware.js";

vi.mock("@hmcts/web-core", () => ({
  errorViewsEn: { error404: { title: "Page not found" } },
  errorViewsCy: { error404: { title: "Heb ddod o hyd i'r dudalen" } }
}));

function stubDeployedEnvironment(overrides: { ENABLE_TEST_SUPPORT?: string; ENABLE_TEST_DATA_CLEANUP?: string } = {}) {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("ENABLE_TEST_SUPPORT", overrides.ENABLE_TEST_SUPPORT ?? "");
  vi.stubEnv("ENABLE_TEST_DATA_CLEANUP", overrides.ENABLE_TEST_DATA_CLEANUP ?? "");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isTestDataCleanupEnabled", () => {
  it("should be off in a deployed environment when neither setting is on", () => {
    // Arrange
    stubDeployedEnvironment();

    // Act
    const result = isTestDataCleanupEnabled();

    // Assert
    expect(result).toBe(false);
  });

  it("should be on outside production", () => {
    // Arrange
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ENABLE_TEST_SUPPORT", "");
    vi.stubEnv("ENABLE_TEST_DATA_CLEANUP", "");

    // Act
    const result = isTestDataCleanupEnabled();

    // Assert
    expect(result).toBe(true);
  });

  it("should be on when test support is enabled", () => {
    // Arrange
    stubDeployedEnvironment({ ENABLE_TEST_SUPPORT: "true" });

    // Act
    const result = isTestDataCleanupEnabled();

    // Assert
    expect(result).toBe(true);
  });

  it("should be on when ENABLE_TEST_DATA_CLEANUP is true and test support is off", () => {
    // Arrange
    stubDeployedEnvironment({ ENABLE_TEST_DATA_CLEANUP: "true" });

    // Act
    const result = isTestDataCleanupEnabled();

    // Assert
    expect(result).toBe(true);
  });

  it.each(["false", "TRUE", "1", "yes"])("should be off when ENABLE_TEST_DATA_CLEANUP is %s", (value) => {
    // Arrange
    stubDeployedEnvironment({ ENABLE_TEST_DATA_CLEANUP: value });

    // Act
    const result = isTestDataCleanupEnabled();

    // Assert
    expect(result).toBe(false);
  });
});

describe("requireTestDataCleanupEnabled", () => {
  let res: Partial<Response>;
  const next = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    res = { status: vi.fn().mockReturnThis(), render: vi.fn(), locals: { locale: "en" } };
  });

  it("should call next when the screen is enabled", () => {
    // Arrange
    stubDeployedEnvironment({ ENABLE_TEST_DATA_CLEANUP: "true" });

    // Act
    requireTestDataCleanupEnabled()({} as Request, res as Response, next);

    // Assert
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("should render the 404 page when the screen is disabled", () => {
    // Arrange
    stubDeployedEnvironment();

    // Act
    requireTestDataCleanupEnabled()({} as Request, res as Response, next);

    // Assert
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.render).toHaveBeenCalledWith("errors/404", expect.objectContaining({ t: { title: "Page not found" } }));
  });

  it("should render the Welsh 404 page for the Welsh locale", () => {
    // Arrange
    stubDeployedEnvironment();
    res.locals = { locale: "cy" };

    // Act
    requireTestDataCleanupEnabled()({} as Request, res as Response, next);

    // Assert
    expect(res.render).toHaveBeenCalledWith("errors/404", expect.objectContaining({ t: { title: "Heb ddod o hyd i'r dudalen" } }));
  });

  it("should apply a setting change without being recreated", () => {
    // Arrange
    const middleware = requireTestDataCleanupEnabled();
    stubDeployedEnvironment();
    middleware({} as Request, res as Response, next);
    stubDeployedEnvironment({ ENABLE_TEST_DATA_CLEANUP: "true" });

    // Act
    middleware({} as Request, res as Response, next);

    // Assert
    expect(next).toHaveBeenCalledOnce();
  });
});
