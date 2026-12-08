import { isMigrationUsersSourceConfigured } from "@hmcts/pip-api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureUserSource } from "./fixture-source.js";
import { createHttpUserSource } from "./http-source.js";
import { createUserSource, isUserSourceConfigured } from "./source-factory.js";

vi.mock("@hmcts/pip-api-client", () => ({
  isMigrationUsersSourceConfigured: vi.fn()
}));

vi.mock("./http-source.js", () => ({
  createHttpUserSource: vi.fn(() => ({ kind: "http" }))
}));

vi.mock("./fixture-source.js", () => ({
  createFixtureUserSource: vi.fn(() => ({ kind: "fixture" }))
}));

describe("createUserSource", () => {
  const originalEnv = process.env;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, NODE_ENV: "development" };
    delete process.env.MIGRATION_USER_SOURCE;
    delete process.env.ENABLE_TEST_SUPPORT;
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    consoleErrorSpy.mockRestore();
  });

  it("should use OG CaTH over HTTP when configured", () => {
    // Arrange
    process.env.MIGRATION_USER_SOURCE = "http";
    vi.mocked(isMigrationUsersSourceConfigured).mockReturnValue(true);

    // Act & Assert
    expect(createUserSource()).toEqual({ kind: "http" });
    expect(createHttpUserSource).toHaveBeenCalled();
  });

  it("should be not configured for http when the URL, scope, client ID, secret or tenant is missing", () => {
    // Arrange
    process.env.MIGRATION_USER_SOURCE = "http";
    vi.mocked(isMigrationUsersSourceConfigured).mockReturnValue(false);

    // Act & Assert
    expect(createUserSource()).toBeUndefined();
    expect(isUserSourceConfigured()).toBe(false);
  });

  it("should use the fixture outside production", () => {
    // Arrange
    process.env.MIGRATION_USER_SOURCE = " Fixture ";

    // Act & Assert
    expect(createUserSource()).toEqual({ kind: "fixture" });
    expect(createFixtureUserSource).toHaveBeenCalled();
  });

  it("should refuse the fixture in production", () => {
    // Arrange
    process.env.MIGRATION_USER_SOURCE = "fixture";
    process.env.NODE_ENV = "production";

    // Act & Assert
    expect(createUserSource()).toBeUndefined();
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("refused in production"));
  });

  it("should allow the fixture in production when test support is enabled, as on preview", () => {
    // Arrange
    process.env.MIGRATION_USER_SOURCE = "fixture";
    process.env.NODE_ENV = "production";
    process.env.ENABLE_TEST_SUPPORT = "true";

    // Act & Assert
    expect(createUserSource()).toEqual({ kind: "fixture" });
  });

  it.each([undefined, "", "pip"])("should be not configured when MIGRATION_USER_SOURCE is %s", (value) => {
    // Arrange
    if (value !== undefined) process.env.MIGRATION_USER_SOURCE = value;

    // Act & Assert
    expect(createUserSource()).toBeUndefined();
  });

  it("should report configured when a source is available", () => {
    // Arrange
    process.env.MIGRATION_USER_SOURCE = "fixture";

    // Act & Assert
    expect(isUserSourceConfigured()).toBe(true);
  });
});
