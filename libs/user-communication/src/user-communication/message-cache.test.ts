import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTtlCache, readCacheTtlMs } from "./message-cache.js";

describe("createTtlCache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should call the loader once within the TTL", async () => {
    // Arrange
    const load = vi.fn().mockResolvedValue(["a"]);
    const cache = createTtlCache(load, 1000, [] as string[]);

    // Act
    await cache.get();
    vi.advanceTimersByTime(999);
    const result = await cache.get();

    // Assert
    expect(result).toEqual(["a"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("should call the loader again after the TTL expires", async () => {
    // Arrange
    const load = vi.fn().mockResolvedValueOnce(["old"]).mockResolvedValueOnce(["new"]);
    const cache = createTtlCache(load, 1000, [] as string[]);

    // Act
    await cache.get();
    vi.advanceTimersByTime(1000);
    const result = await cache.get();

    // Assert
    expect(result).toEqual(["new"]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("should share one in-flight promise between concurrent calls", async () => {
    // Arrange
    const load = vi.fn().mockResolvedValue(["a"]);
    const cache = createTtlCache(load, 1000, [] as string[]);

    // Act
    const [first, second] = [cache.get(), cache.get()];

    // Assert
    expect(first).toBe(second);
    await expect(first).resolves.toEqual(["a"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("should load on every call when the TTL is 0", async () => {
    // Arrange
    const load = vi.fn().mockResolvedValue(["a"]);
    const cache = createTtlCache(load, 0, [] as string[]);

    // Act
    await cache.get();
    await cache.get();

    // Assert
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("should serve the fallback after a failed load until the failure TTL expires, then retry", async () => {
    // Arrange
    const load = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce(["a"]);
    const cache = createTtlCache(load, 60_000, [] as string[]);

    // Act
    await expect(cache.get()).rejects.toThrow("db down");
    vi.advanceTimersByTime(9_999);
    const duringFailure = await cache.get();
    vi.advanceTimersByTime(1);
    const afterFailure = await cache.get();

    // Assert
    expect(duringFailure).toEqual([]);
    expect(afterFailure).toEqual(["a"]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("should not hold the fallback for longer than the normal TTL", async () => {
    // Arrange
    const load = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce(["a"]);
    const cache = createTtlCache(load, 0, [] as string[]);

    // Act
    await expect(cache.get()).rejects.toThrow("db down");
    const result = await cache.get();

    // Assert
    expect(result).toEqual(["a"]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("should reject a load that takes longer than the timeout and serve the fallback afterwards", async () => {
    // Arrange
    const load = vi.fn().mockReturnValueOnce(new Promise(() => {}));
    const cache = createTtlCache(load, 60_000, [] as string[]);

    // Act
    const pending = cache.get();
    const assertion = expect(pending).rejects.toThrow("Load timed out after 1000ms");
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    const result = await cache.get();

    // Assert
    expect(result).toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("should not reject a load that finishes within the timeout", async () => {
    // Arrange
    const load = vi.fn(() => new Promise<string[]>((resolve) => setTimeout(() => resolve(["slow"]), 999)));
    const cache = createTtlCache(load, 60_000, [] as string[]);

    // Act
    const pending = cache.get();
    await vi.advanceTimersByTimeAsync(999);
    const result = await pending;

    // Assert
    expect(result).toEqual(["slow"]);
  });

  it("should not let a late failure replace a newer entry", async () => {
    // Arrange
    let rejectFirst: (error: Error) => void = () => {};
    const load = vi
      .fn()
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          rejectFirst = reject;
        })
      )
      .mockResolvedValueOnce(["new"]);
    const cache = createTtlCache(load, 100, [] as string[]);

    // Act
    const first = cache.get();
    vi.advanceTimersByTime(100);
    await cache.get();
    rejectFirst(new Error("db down"));
    await expect(first).rejects.toThrow("db down");
    const result = await cache.get();

    // Assert
    expect(result).toEqual(["new"]);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("readCacheTtlMs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("should default to 60000 when the variable is not set", () => {
    // Arrange
    vi.stubEnv("USER_COMMUNICATION_CACHE_TTL_MS", undefined);

    // Act
    const result = readCacheTtlMs();

    // Assert
    expect(result).toBe(60000);
  });

  it.each([
    ["0", 0],
    ["5000", 5000]
  ])("should use the configured value %s", (value, expected) => {
    // Arrange
    vi.stubEnv("USER_COMMUNICATION_CACHE_TTL_MS", value);

    // Act
    const result = readCacheTtlMs();

    // Assert
    expect(result).toBe(expected);
  });

  it.each(["", "-1", "abc", "1.5"])("should fall back to the default when the value is %j", (value) => {
    // Arrange
    vi.stubEnv("USER_COMMUNICATION_CACHE_TTL_MS", value);

    // Act
    const result = readCacheTtlMs();

    // Assert
    expect(result).toBe(60000);
  });
});
