import { init, type LDClient } from "@launchdarkly/node-server-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeFeatureFlags, evaluateFlag, isFeatureEnabled } from "./launch-darkly.js";

vi.mock("@launchdarkly/node-server-sdk", () => ({
  init: vi.fn()
}));

const SDK_KEY = "sdk-test-key";

function createMockClient(overrides: Partial<Record<keyof LDClient, unknown>> = {}) {
  return {
    waitForInitialization: vi.fn().mockResolvedValue(undefined),
    variationDetail: vi.fn().mockResolvedValue({ value: true, reason: { kind: "FALLTHROUGH" } }),
    close: vi.fn(),
    ...overrides
  };
}

function useClient(client: ReturnType<typeof createMockClient>) {
  vi.mocked(init).mockReturnValue(client as unknown as LDClient);
}

describe("launch-darkly", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("CATH_LD_KEY", SDK_KEY);
  });

  afterEach(async () => {
    await closeFeatureFlags();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("isFeatureEnabled", () => {
    it("should return the fallback and never initialise a client when CATH_LD_KEY is not set", async () => {
      // Arrange
      vi.stubEnv("CATH_LD_KEY", "");

      // Act
      const withDefault = await isFeatureEnabled("my-flag", "user-1");
      const withFallback = await isFeatureEnabled("my-flag", "user-1", true);

      // Assert
      expect(withDefault).toBe(false);
      expect(withFallback).toBe(true);
      expect(init).not.toHaveBeenCalled();
    });

    it("should return the flag value and pass the context key through when the client is initialised", async () => {
      // Arrange
      const client = createMockClient();
      useClient(client);

      // Act
      const result = await isFeatureEnabled("my-flag", "user-1");

      // Assert
      expect(result).toBe(true);
      expect(init).toHaveBeenCalledWith(SDK_KEY);
      expect(client.variationDetail).toHaveBeenCalledWith("my-flag", { key: "user-1" }, false);
    });

    it("should read CATH_LD_KEY when called rather than when the module loads", async () => {
      // Arrange
      vi.stubEnv("CATH_LD_KEY", "");
      await isFeatureEnabled("my-flag", "user-1");
      vi.stubEnv("CATH_LD_KEY", "late-key");
      useClient(createMockClient());

      // Act
      const result = await isFeatureEnabled("my-flag", "user-1");

      // Assert
      expect(result).toBe(true);
      expect(init).toHaveBeenCalledWith("late-key");
    });

    it("should return the fallback and keep the client when initialisation times out", async () => {
      // Arrange
      const client = createMockClient({
        waitForInitialization: vi.fn().mockRejectedValue(new Error("timeout")),
        variationDetail: vi.fn().mockResolvedValue({ value: false, reason: { kind: "ERROR", errorKind: "CLIENT_NOT_READY" } })
      });
      useClient(client);

      // Act
      const first = await isFeatureEnabled("my-flag", "user-1");
      const second = await isFeatureEnabled("my-flag", "user-1");

      // Assert
      expect(first).toBe(false);
      expect(second).toBe(false);
      expect(init).toHaveBeenCalledTimes(1);
      expect(client.waitForInitialization).toHaveBeenCalledTimes(1);
      expect(client.close).not.toHaveBeenCalled();
    });

    it("should create a single client when first calls are concurrent", async () => {
      // Arrange
      useClient(createMockClient());

      // Act
      await Promise.all([isFeatureEnabled("a", "user-1"), isFeatureEnabled("b", "user-1"), isFeatureEnabled("c", "user-1")]);

      // Assert
      expect(init).toHaveBeenCalledTimes(1);
    });

    it("should return the fallback when variationDetail throws", async () => {
      // Arrange
      useClient(createMockClient({ variationDetail: vi.fn().mockRejectedValue(new Error("boom")) }));

      // Act
      const result = await isFeatureEnabled("my-flag", "user-1", true);

      // Assert
      expect(result).toBe(true);
    });

    it("should return the fallback when the client cannot be created", async () => {
      // Arrange
      vi.mocked(init).mockImplementation(() => {
        throw new Error("bad key");
      });

      // Act
      const result = await isFeatureEnabled("my-flag", "user-1");

      // Assert
      expect(result).toBe(false);
    });
  });

  describe("evaluateFlag", () => {
    it("should mark the result as fallback when there is no client", async () => {
      // Arrange
      vi.stubEnv("CATH_LD_KEY", "");

      // Act
      const result = await evaluateFlag("my-flag", { key: "ctx" }, true);

      // Assert
      expect(result).toEqual({ value: true, isFallback: true });
    });

    it("should mark the result as fallback when the reason is ERROR", async () => {
      // Arrange
      useClient(createMockClient({ variationDetail: vi.fn().mockResolvedValue({ value: false, reason: { kind: "ERROR", errorKind: "FLAG_NOT_FOUND" } }) }));

      // Act
      const result = await evaluateFlag("missing-flag", { key: "ctx" }, false);

      // Assert
      expect(result).toEqual({ value: false, isFallback: true });
    });

    it("should mark the result as fallback when the flag is not boolean", async () => {
      // Arrange
      useClient(createMockClient({ variationDetail: vi.fn().mockResolvedValue({ value: "yes", reason: { kind: "FALLTHROUGH" } }) }));

      // Act
      const result = await evaluateFlag("string-flag", { key: "ctx" }, false);

      // Assert
      expect(result).toEqual({ value: false, isFallback: true });
    });

    it("should return the real value when the flag evaluates to false", async () => {
      // Arrange
      useClient(createMockClient({ variationDetail: vi.fn().mockResolvedValue({ value: false, reason: { kind: "OFF" } }) }));

      // Act
      const result = await evaluateFlag("my-flag", { key: "ctx" }, true);

      // Assert
      expect(result).toEqual({ value: false, isFallback: false });
    });
  });

  describe("closeFeatureFlags", () => {
    it("should close the client and initialise a new one on the next call", async () => {
      // Arrange
      const firstClient = createMockClient();
      const secondClient = createMockClient();
      vi.mocked(init)
        .mockReturnValueOnce(firstClient as unknown as LDClient)
        .mockReturnValueOnce(secondClient as unknown as LDClient);
      await isFeatureEnabled("my-flag", "user-1");

      // Act
      await closeFeatureFlags();
      await isFeatureEnabled("my-flag", "user-1");

      // Assert
      expect(firstClient.close).toHaveBeenCalledTimes(1);
      expect(init).toHaveBeenCalledTimes(2);
      expect(secondClient.variationDetail).toHaveBeenCalled();
    });

    it("should do nothing when no client was created", async () => {
      // Act / Assert
      await expect(closeFeatureFlags()).resolves.toBeUndefined();
    });
  });
});
