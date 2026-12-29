import { statfs } from "node:fs/promises";
import { downloadMigrationPublicationFiles, getMigrationPublications } from "@hmcts/pip-api-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DownloadLimits } from "./download-limits.js";
import { createHttpPublicationSource } from "./http-source.js";
import { FileBundleError, PublicationSourceUnavailableError, RunStoppedError } from "./source.js";
import { openZipFileBundle } from "./zip-file-bundle.js";

vi.mock("node:fs/promises", () => ({ statfs: vi.fn() }));
vi.mock("@hmcts/pip-api-client", () => ({ getMigrationPublications: vi.fn(), downloadMigrationPublicationFiles: vi.fn() }));
vi.mock("./zip-file-bundle.js", () => ({ openZipFileBundle: vi.fn() }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const DAY = { from: "2026-11-02", to: "2026-11-02" };
const LIMITS: DownloadLimits = { maxZipBytes: 1000, maxEntryBytes: 100, maxTotalUncompressedBytes: 2000, maxEntries: 10, minFreeTempBytes: 200 };

function freeSpace(bytes: number) {
  vi.mocked(statfs).mockResolvedValue({ bavail: bytes, bsize: 1 } as Awaited<ReturnType<typeof statfs>>);
}

describe("createHttpPublicationSource", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    freeSpace(1_000_000);
  });

  describe("fetchPublications", () => {
    it("should fetch every publication, unfiltered, in the given mode with the stop signal", async () => {
      // Arrange
      const signal = new AbortController().signal;
      vi.mocked(getMigrationPublications).mockResolvedValue({ kind: "publications", publications: [{ artefactId: "a1" }] });

      // Act
      const publications = await createHttpPublicationSource("/scratch", LIMITS).fetchPublications("interactive", signal);

      // Assert
      expect(publications).toEqual([{ artefactId: "a1" }]);
      expect(getMigrationPublications).toHaveBeenCalledWith({}, "interactive", signal);
    });

    it("should default to the background mode", async () => {
      vi.mocked(getMigrationPublications).mockResolvedValue({ kind: "publications", publications: [] });
      await createHttpPublicationSource("/scratch", LIMITS).fetchPublications();
      expect(getMigrationPublications).toHaveBeenCalledWith({}, "background", undefined);
    });

    it.each([
      [{ kind: "not-configured" as const }, "not-configured"],
      [{ kind: "unauthorised" as const, status: 403 }, "not-authorised"],
      [{ kind: "unexpected-response" as const, status: 400 }, "unexpected-response"],
      [{ kind: "unavailable" as const, reason: "timeout" as const }, "timeout"],
      [{ kind: "unavailable" as const, reason: "network-error" as const }, "unreachable"]
    ])("should throw for %j", async (result, reason) => {
      // Arrange
      vi.mocked(getMigrationPublications).mockResolvedValue(result);

      // Act
      const error = await createHttpPublicationSource("/scratch", LIMITS)
        .fetchPublications()
        .catch((caught: unknown) => caught);

      // Assert
      expect(error).toBeInstanceOf(PublicationSourceUnavailableError);
      expect((error as PublicationSourceUnavailableError).reason).toBe(reason);
    });

    it("should throw RunStoppedError when the fetch was aborted", async () => {
      vi.mocked(getMigrationPublications).mockResolvedValue({ kind: "aborted" });
      await expect(createHttpPublicationSource("/scratch", LIMITS).fetchPublications()).rejects.toBeInstanceOf(RunStoppedError);
    });
  });

  describe("fetchPublicationFiles", () => {
    it("should download the day to a temporary file named for the run, capped at the zip limit, and open it", async () => {
      // Arrange
      const bundle = { manifest: [], readEntry: vi.fn(), dispose: vi.fn() };
      const signal = new AbortController().signal;
      vi.mocked(downloadMigrationPublicationFiles).mockResolvedValue({ kind: "downloaded", bytes: 10 });
      vi.mocked(openZipFileBundle).mockResolvedValue(bundle);

      // Act
      const result = await createHttpPublicationSource("/scratch", LIMITS).fetchPublicationFiles(DAY, `${RUN_ID}/../x`, signal);

      // Assert
      expect(result).toBe(bundle);
      const zipPath = `/scratch/migration-${RUN_ID}x-2026-11-02.zip`;
      expect(downloadMigrationPublicationFiles).toHaveBeenCalledWith({ lastReceivedDateFrom: "2026-11-02", lastReceivedDateTo: "2026-11-02" }, zipPath, {
        maxBytes: 1000,
        signal
      });
      expect(openZipFileBundle).toHaveBeenCalledWith(zipPath, LIMITS);
    });

    it("should name a range's file by both days", async () => {
      // Arrange
      vi.mocked(downloadMigrationPublicationFiles).mockResolvedValue({ kind: "downloaded", bytes: 10 });

      // Act
      await createHttpPublicationSource("/scratch", LIMITS).fetchPublicationFiles({ from: "2026-11-01", to: "2026-11-03" }, RUN_ID);

      // Assert
      expect(downloadMigrationPublicationFiles).toHaveBeenCalledWith(
        { lastReceivedDateFrom: "2026-11-01", lastReceivedDateTo: "2026-11-03" },
        `/scratch/migration-${RUN_ID}-2026-11-01-2026-11-03.zip`,
        expect.anything()
      );
    });

    it("should cap the download at the room left on the disk above the reserve", async () => {
      // Arrange
      freeSpace(700);
      vi.mocked(downloadMigrationPublicationFiles).mockResolvedValue({ kind: "downloaded", bytes: 10 });

      // Act
      await createHttpPublicationSource("/scratch", LIMITS).fetchPublicationFiles(DAY, RUN_ID);

      // Assert
      expect(downloadMigrationPublicationFiles).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ maxBytes: 500 }));
    });

    it("should use the zip limit when free space cannot be read", async () => {
      // Arrange
      vi.mocked(statfs).mockRejectedValue(new Error("ENOSYS"));
      vi.mocked(downloadMigrationPublicationFiles).mockResolvedValue({ kind: "downloaded", bytes: 10 });

      // Act
      await createHttpPublicationSource("/scratch", LIMITS).fetchPublicationFiles(DAY, RUN_ID);

      // Assert
      expect(downloadMigrationPublicationFiles).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ maxBytes: 1000 }));
    });

    it("should stop the run, without downloading, when free space is below the reserve", async () => {
      // Arrange
      freeSpace(150);

      // Act
      const error = await createHttpPublicationSource("/scratch", LIMITS)
        .fetchPublicationFiles(DAY, RUN_ID)
        .catch((caught: unknown) => caught);

      // Assert
      expect(error).toMatchObject({ reason: "TEMP_STORAGE_LOW", isFatal: true });
      expect(downloadMigrationPublicationFiles).not.toHaveBeenCalled();
    });

    it.each([
      ["no space", { kind: "no-space" as const }, { detail: "temp storage", isFatal: true, reason: "TEMP_STORAGE_LOW" }],
      ["a 400", { kind: "unexpected-response" as const, status: 400 }, { detail: "OG CaTH returned HTTP 400", isFatal: false, reason: "FILE_ERROR" }],
      [
        "a zip over the zip limit",
        { kind: "too-large" as const, limitBytes: 1000 },
        { detail: "zip larger than 1000 bytes", isFatal: false, reason: "FILE_LIMIT_EXCEEDED" }
      ],
      [
        "a zip that filled the room left on the disk",
        { kind: "too-large" as const, limitBytes: 500 },
        { detail: "temporary storage filled before the download finished", isFatal: true, reason: "TEMP_STORAGE_LOW" }
      ]
    ])("should throw a bundle error for %s", async (_name, result, expected) => {
      // Arrange
      vi.mocked(downloadMigrationPublicationFiles).mockResolvedValue(result);

      // Act
      const error = await createHttpPublicationSource("/scratch", LIMITS)
        .fetchPublicationFiles(DAY, RUN_ID)
        .catch((caught: unknown) => caught);

      // Assert
      expect(error).toBeInstanceOf(FileBundleError);
      expect(error).toMatchObject(expected);
      expect(openZipFileBundle).not.toHaveBeenCalled();
    });

    it("should throw RunStoppedError when the download was aborted", async () => {
      vi.mocked(downloadMigrationPublicationFiles).mockResolvedValue({ kind: "aborted" });
      await expect(createHttpPublicationSource("/scratch", LIMITS).fetchPublicationFiles(DAY, RUN_ID)).rejects.toBeInstanceOf(RunStoppedError);
    });

    it.each([
      [{ kind: "not-configured" as const }, "not-configured"],
      [{ kind: "unauthorised" as const, status: 401 }, "not-authorised"],
      [{ kind: "unavailable" as const, reason: "server-error" as const }, "unreachable"],
      [{ kind: "unavailable" as const, reason: "timeout" as const }, "timeout"]
    ])("should throw source unavailable for %j", async (result, reason) => {
      // Arrange
      vi.mocked(downloadMigrationPublicationFiles).mockResolvedValue(result);

      // Act
      const error = await createHttpPublicationSource("/scratch", LIMITS)
        .fetchPublicationFiles(DAY, RUN_ID)
        .catch((caught: unknown) => caught);

      // Assert
      expect(error).toBeInstanceOf(PublicationSourceUnavailableError);
      expect((error as PublicationSourceUnavailableError).reason).toBe(reason);
    });
  });
});
