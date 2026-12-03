import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOgCathTarget, isFixtureTargetActive, isOgCathTargetConfigured } from "./target-factory.js";

vi.mock("./http-target.js", () => ({ createHttpOgCathTarget: vi.fn(() => ({ kind: "http" })) }));
vi.mock("./fixture-target.js", () => ({ createFixtureOgCathTarget: vi.fn(() => ({ kind: "fixture" })) }));

const CREDENTIALS = {
  PIP_ACCOUNT_MANAGEMENT_URL: "https://pip-account-management.staging.platform.hmcts.net",
  PIP_ACCOUNT_MANAGEMENT_SCOPE: "api://account-management-app-id",
  AZURE_TENANT_ID: "tenant-id",
  PIP_API_CLIENT_ID: "client-id",
  PIP_API_CLIENT_SECRET: "client-secret"
};

describe("createOgCathTarget", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, ...CREDENTIALS, NODE_ENV: "development" };
    delete process.env.MIGRATION_REVERSE_TARGET;
    delete process.env.ENABLE_TEST_SUPPORT;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it("should write to OG CaTH over HTTP when set to http with every credential", () => {
    // Arrange
    process.env.MIGRATION_REVERSE_TARGET = "http";

    // Act & Assert
    expect(createOgCathTarget()).toEqual({ kind: "http" });
    expect(isOgCathTargetConfigured()).toBe(true);
    expect(isFixtureTargetActive()).toBe(false);
  });

  it.each(Object.keys(CREDENTIALS))("should not be configured for http when %s is missing", (name) => {
    // Arrange
    process.env.MIGRATION_REVERSE_TARGET = "http";
    delete process.env[name];

    // Act & Assert
    expect(createOgCathTarget()).toBeUndefined();
  });

  it("should use the fixture outside production", () => {
    // Arrange
    process.env.MIGRATION_REVERSE_TARGET = " Fixture ";

    // Act & Assert
    expect(createOgCathTarget()).toEqual({ kind: "fixture" });
    expect(isFixtureTargetActive()).toBe(true);
  });

  it("should allow the fixture in a production build with test support enabled, as preview runs", () => {
    // Arrange
    process.env.NODE_ENV = "production";
    process.env.ENABLE_TEST_SUPPORT = "true";
    process.env.MIGRATION_REVERSE_TARGET = "fixture";

    // Act & Assert
    expect(createOgCathTarget()).toEqual({ kind: "fixture" });
  });

  it("should refuse the fixture in production and log why", () => {
    // Arrange
    process.env.NODE_ENV = "production";
    process.env.MIGRATION_REVERSE_TARGET = "fixture";

    // Act & Assert
    expect(createOgCathTarget()).toBeUndefined();
    expect(isFixtureTargetActive()).toBe(false);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("refused in production"));
  });

  it.each([
    { name: "unset", value: undefined },
    { name: "the empty string prod renders", value: "" },
    { name: "an unknown value", value: "pip" }
  ])("should not be configured when $name", ({ value }) => {
    // Arrange
    if (value !== undefined) process.env.MIGRATION_REVERSE_TARGET = value;

    // Act & Assert
    expect(createOgCathTarget()).toBeUndefined();
    expect(isOgCathTargetConfigured()).toBe(false);
  });
});
