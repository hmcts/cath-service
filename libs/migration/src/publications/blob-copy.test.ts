import { createHash } from "node:crypto";
import { deleteBlob, downloadBlob, getBlobChecksum, uploadBlobWithMd5 } from "@hmcts/azure-blob";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteBlobs, readBackup, restoreBlob, stagingBlobFor, targetBlobFor, uploadVerified } from "./blob-copy.js";

vi.mock("@hmcts/azure-blob", () => ({
  CONTAINER: { ARTEFACT: "artefact", PUBLICATIONS: "publications" },
  deleteBlob: vi.fn(),
  downloadBlob: vi.fn(),
  getBlobChecksum: vi.fn(),
  uploadBlobWithMd5: vi.fn()
}));

const BUFFER = Buffer.from("payload");
const MD5 = createHash("md5").update(BUFFER).digest();
const MATCHING = { size: BUFFER.length, contentMd5: MD5.toString("base64") };

describe("targetBlobFor", () => {
  it.each([
    ["JSON", { container: "artefact", name: "a1" }],
    ["FLAT_FILE", { container: "artefact", name: "a1" }],
    ["PDF", { container: "publications", name: "a1.pdf", contentType: "application/pdf" }],
    ["EXCEL", { container: "publications", name: "a1.xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }],
    ["ADDITIONAL_PDF", undefined],
    ["UNKNOWN", undefined]
  ])("should place a %s file where AI CaTH keeps it", (fileType, expected) => {
    expect(targetBlobFor("a1", fileType)).toEqual(expected);
  });
});

describe("uploadVerified", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("should upload with the MD5 and succeed when the read-back matches", async () => {
    // Arrange
    vi.mocked(getBlobChecksum).mockResolvedValue(MATCHING);

    // Act
    const isVerified = await uploadVerified({ container: "publications", name: "a1.pdf", contentType: "application/pdf" }, { buffer: BUFFER, md5: MD5 });

    // Assert
    expect(isVerified).toBe(true);
    expect(uploadBlobWithMd5).toHaveBeenCalledWith("a1.pdf", BUFFER, { contentMd5: MD5, contentType: "application/pdf" }, "publications");
    expect(getBlobChecksum).toHaveBeenCalledWith("a1.pdf", "publications");
  });

  it("should try once more when the first read-back does not match", async () => {
    // Arrange
    vi.mocked(getBlobChecksum).mockResolvedValueOnce({ size: 1 }).mockResolvedValueOnce(MATCHING);

    // Act
    const isVerified = await uploadVerified({ container: "artefact", name: "a1" }, { buffer: BUFFER, md5: MD5 });

    // Assert
    expect(isVerified).toBe(true);
    expect(uploadBlobWithMd5).toHaveBeenCalledTimes(2);
  });

  it("should fail after two attempts, logging only the container", async () => {
    // Arrange
    vi.mocked(uploadBlobWithMd5).mockRejectedValueOnce(new Error("secret detail")).mockResolvedValueOnce();
    vi.mocked(getBlobChecksum).mockResolvedValue(null);

    // Act
    const isVerified = await uploadVerified({ container: "artefact", name: "a1" }, { buffer: BUFFER, md5: MD5 });

    // Assert
    expect(isVerified).toBe(false);
    expect(uploadBlobWithMd5).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("secret detail");
  });
});

describe("deleteBlobs", () => {
  it("should delete every blob, carrying on when one fails", async () => {
    // Arrange
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(deleteBlob).mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce();

    // Act
    await deleteBlobs([
      { container: "artefact", name: "a1" },
      { container: "publications", name: "a1.pdf" }
    ]);

    // Assert
    expect(deleteBlob).toHaveBeenCalledWith("a1", "artefact");
    expect(deleteBlob).toHaveBeenCalledWith("a1.pdf", "publications");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });
});

describe("stagingBlobFor", () => {
  it("should put the file under the run's staging prefix in the same container", () => {
    expect(stagingBlobFor({ container: "publications", name: "a1.pdf", contentType: "application/pdf" }, "run-1")).toEqual({
      container: "publications",
      name: "migration-staging/run-1/a1.pdf",
      contentType: "application/pdf"
    });
  });
});

describe("readBackup", () => {
  it("should download AI CaTH's current copy", async () => {
    vi.mocked(downloadBlob).mockResolvedValue(BUFFER);
    await expect(readBackup({ container: "artefact", name: "a1" })).resolves.toBe(BUFFER);
    expect(downloadBlob).toHaveBeenCalledWith("a1", "artefact");
  });
});

describe("restoreBlob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should upload the earlier copy with its own MD5 and verify it", async () => {
    // Arrange
    vi.mocked(getBlobChecksum).mockResolvedValue(MATCHING);

    // Act
    const isRestored = await restoreBlob({ container: "artefact", name: "a1" }, BUFFER);

    // Assert
    expect(isRestored).toBe(true);
    expect(uploadBlobWithMd5).toHaveBeenCalledWith("a1", BUFFER, { contentMd5: MD5, contentType: undefined }, "artefact");
  });

  it("should remove the new copy when AI CaTH had none before", async () => {
    // Arrange
    vi.mocked(deleteBlob).mockResolvedValue();

    // Act
    const isRestored = await restoreBlob({ container: "publications", name: "a1.pdf" }, null);

    // Assert
    expect(isRestored).toBe(true);
    expect(deleteBlob).toHaveBeenCalledWith("a1.pdf", "publications");
    expect(uploadBlobWithMd5).not.toHaveBeenCalled();
  });
});
