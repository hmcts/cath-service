import { afterEach, describe, expect, it, vi } from "vitest";
import { isTestSupportEnabled } from "./config.js";

describe("isTestSupportEnabled", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { nodeEnv: "development", enableTestSupport: undefined, expected: true },
    { nodeEnv: "test", enableTestSupport: "false", expected: true },
    { nodeEnv: "production", enableTestSupport: undefined, expected: false },
    { nodeEnv: "production", enableTestSupport: "false", expected: false },
    { nodeEnv: "production", enableTestSupport: "TRUE", expected: false },
    { nodeEnv: "production", enableTestSupport: "true", expected: true }
  ])("should return $expected when NODE_ENV is $nodeEnv and ENABLE_TEST_SUPPORT is $enableTestSupport", ({ nodeEnv, enableTestSupport, expected }) => {
    // Arrange
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("ENABLE_TEST_SUPPORT", enableTestSupport);

    // Act
    const result = isTestSupportEnabled();

    // Assert
    expect(result).toBe(expected);
  });
});
