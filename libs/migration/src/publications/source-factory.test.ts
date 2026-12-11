import { isMigrationPublicationsSourceConfigured } from "@hmcts/pip-api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixturePublicationSource } from "./fixture-source.js";
import { createHttpPublicationSource } from "./http-source.js";
import { createPublicationSource, isPublicationSourceConfigured } from "./source-factory.js";

vi.mock("@hmcts/pip-api-client", () => ({ isMigrationPublicationsSourceConfigured: vi.fn() }));
vi.mock("./http-source.js", () => ({ createHttpPublicationSource: vi.fn(() => ({ kind: "http" })) }));
vi.mock("./fixture-source.js", () => ({ createFixturePublicationSource: vi.fn(() => ({ kind: "fixture" })) }));

describe("createPublicationSource", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    errorSpy.mockRestore();
  });

  it("should be not configured when MIGRATION_PUBLICATION_SOURCE is unset or unknown", () => {
    // Arrange
    vi.stubEnv("MIGRATION_PUBLICATION_SOURCE", "");

    // Act & Assert
    expect(createPublicationSource()).toBeUndefined();
    vi.stubEnv("MIGRATION_PUBLICATION_SOURCE", "database");
    expect(isPublicationSourceConfigured()).toBe(false);
  });

  it("should use the PIP client when http is chosen and it is configured", () => {
    // Arrange
    vi.stubEnv("MIGRATION_PUBLICATION_SOURCE", " HTTP ");
    vi.mocked(isMigrationPublicationsSourceConfigured).mockReturnValue(true);

    // Act & Assert
    expect(createPublicationSource()).toEqual({ kind: "http" });
    expect(createHttpPublicationSource).toHaveBeenCalled();
  });

  it("should be not configured when http is chosen without the PIP settings", () => {
    // Arrange
    vi.stubEnv("MIGRATION_PUBLICATION_SOURCE", "http");
    vi.mocked(isMigrationPublicationsSourceConfigured).mockReturnValue(false);

    // Act & Assert
    expect(createPublicationSource()).toBeUndefined();
  });

  it("should use the fixture outside production", () => {
    // Arrange
    vi.stubEnv("MIGRATION_PUBLICATION_SOURCE", "fixture");
    vi.stubEnv("NODE_ENV", "development");

    // Act & Assert
    expect(isPublicationSourceConfigured()).toBe(true);
    expect(createFixturePublicationSource).toHaveBeenCalled();
  });

  it("should use the fixture in production only when test support is enabled", () => {
    // Arrange
    vi.stubEnv("MIGRATION_PUBLICATION_SOURCE", "fixture");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_TEST_SUPPORT", "true");

    // Act & Assert
    expect(createPublicationSource()).toEqual({ kind: "fixture" });
  });

  it("should refuse the fixture in production", () => {
    // Arrange
    vi.stubEnv("MIGRATION_PUBLICATION_SOURCE", "fixture");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_TEST_SUPPORT", "");

    // Act & Assert
    expect(createPublicationSource()).toBeUndefined();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("refused in production"));
  });
});
