import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readDownloadLimits } from "./download-limits.js";

const MB = 1024 ** 2;

describe("readDownloadLimits", () => {
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleWarnSpy.mockRestore();
  });

  it("should use the defaults when nothing is set", () => {
    expect(readDownloadLimits({})).toEqual({
      maxZipBytes: 4096 * MB,
      maxEntryBytes: 256 * MB,
      maxTotalUncompressedBytes: 8192 * MB,
      maxEntries: 100_000,
      minFreeTempBytes: 1024 * MB
    });
  });

  it("should read sizes in MB and the entry count as a count", () => {
    // Act
    const limits = readDownloadLimits({
      MIGRATION_PUBLICATION_MAX_ZIP_MB: "100",
      MIGRATION_PUBLICATION_MAX_ENTRY_MB: "0.5",
      MIGRATION_PUBLICATION_MAX_UNCOMPRESSED_MB: " 200 ",
      MIGRATION_PUBLICATION_MAX_ZIP_ENTRIES: "50",
      MIGRATION_PUBLICATION_MIN_FREE_TEMP_MB: "10"
    });

    // Assert
    expect(limits).toEqual({ maxZipBytes: 100 * MB, maxEntryBytes: MB / 2, maxTotalUncompressedBytes: 200 * MB, maxEntries: 50, minFreeTempBytes: 10 * MB });
  });

  it.each(["0", "-5", "lots"])("should fall back to the default and warn for %s", (value) => {
    // Act
    const limits = readDownloadLimits({ MIGRATION_PUBLICATION_MAX_ZIP_MB: value });

    // Assert
    expect(limits.maxZipBytes).toBe(4096 * MB);
    expect(consoleWarnSpy).toHaveBeenCalledWith("MIGRATION_PUBLICATION_MAX_ZIP_MB is not a positive number; using the default");
  });
});
