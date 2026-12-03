import { createHash } from "node:crypto";
import { validateListTypeJson } from "@hmcts/list-types-common";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isReadBackMatch, md5, parsePayload, readVerifiedFile, toVerified, validatePayload } from "./file-verification.js";
import { EntryChecksumError, type FileBundle, FileBundleError, type ManifestFile } from "./source.js";

vi.mock("@hmcts/list-types-common", () => ({ validateListTypeJson: vi.fn() }));

const CONTENT = Buffer.from('{"courtLists":[]}');
const CONTENT_JSON = { courtLists: [] };
const REFERENCE = {
  locationIds: new Set<number>(),
  listTypeIdByName: new Map(),
  listTypes: [{ id: 999, name: "CIVIL_DAILY_CAUSE_LIST", friendlyName: "Civil" }]
};

function bundle(readEntry: FileBundle["readEntry"]): FileBundle {
  return { manifest: [], readEntry, dispose: async () => undefined };
}

function file(overrides: Partial<ManifestFile> = {}): ManifestFile {
  return { fileName: "a1", fileType: "JSON", status: "FOUND", size: CONTENT.length, path: "artefact/a1", ...overrides };
}

describe("readVerifiedFile", () => {
  it("should return the bytes with their MD5 and SHA-256 when the size matches", async () => {
    // Act
    const result = await readVerifiedFile(
      bundle(async () => CONTENT),
      file()
    );

    // Assert
    expect(result).toEqual({
      kind: "verified",
      buffer: CONTENT,
      md5: createHash("md5").update(CONTENT).digest(),
      sha256: createHash("sha256").update(CONTENT).digest("hex"),
      isSizeChecked: true
    });
  });

  it("should accept a file the manifest gives no size for, marking it as checked by CRC-32 only", async () => {
    const result = await readVerifiedFile(
      bundle(async () => CONTENT),
      file({ size: null })
    );
    expect(result).toMatchObject({ kind: "verified", isSizeChecked: false });
  });

  it.each([
    ["not found in OG CaTH", file({ status: "NOT_FOUND", path: null }), "FILE_MISSING", "not found in OG CaTH"],
    ["found but without a path", file({ path: null }), "FILE_MISSING", "not found in OG CaTH"],
    ["in error in OG CaTH", file({ status: "ERROR", path: null }), "FILE_ERROR", "OG CaTH could not read the file"]
  ])("should fail a file %s without reading the zip", async (_name, manifestFile, reason, detail) => {
    // Arrange
    const readEntry = vi.fn();

    // Act
    const result = await readVerifiedFile(bundle(readEntry), manifestFile);

    // Assert
    expect(result).toEqual({ kind: "failed", reason, detail });
    expect(readEntry).not.toHaveBeenCalled();
  });

  it.each([
    ["a CRC-32 failure", new EntryChecksumError("artefact/a1"), "FILE_CHECKSUM_MISMATCH", "CRC-32 check failed"],
    ["an entry missing from the zip", new FileBundleError("entry not in the zip"), "FILE_MISSING", "not in the zip"],
    ["any other read error", new Error("EIO"), "FILE_ERROR", "could not be read from the zip"]
  ])("should fail %s", async (_name, error, reason, detail) => {
    const result = await readVerifiedFile(
      bundle(async () => {
        throw error;
      }),
      file()
    );
    expect(result).toEqual({ kind: "failed", reason, detail });
  });

  it("should fail a file whose size differs from the manifest", async () => {
    const result = await readVerifiedFile(
      bundle(async () => CONTENT),
      file({ size: CONTENT.length + 1 })
    );
    expect(result).toEqual({ kind: "failed", reason: "FILE_SIZE_MISMATCH", detail: `expected ${CONTENT.length + 1} bytes, got ${CONTENT.length}` });
  });
});

describe("validatePayload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should validate the JSON against the list type's schema, looked up by its AI CaTH ID", async () => {
    // Arrange
    vi.mocked(validateListTypeJson).mockResolvedValue({ isValid: true, errors: [], schemaVersion: "1" });

    // Act
    const result = await validatePayload(CONTENT_JSON, 999, REFERENCE);

    // Assert
    expect(result).toEqual({ kind: "valid" });
    expect(validateListTypeJson).toHaveBeenCalledWith("999", { courtLists: [] }, REFERENCE.listTypes);
  });

  it("should name the first failing path and rule", async () => {
    // Arrange
    vi.mocked(validateListTypeJson).mockResolvedValue({
      isValid: false,
      errors: [{ instancePath: "/courtLists/0", message: "must have required property 'courtHouse'" }, { instancePath: "/x" }],
      schemaVersion: "1"
    });

    // Act & Assert
    await expect(validatePayload(CONTENT_JSON, 999, REFERENCE)).resolves.toEqual({
      kind: "invalid",
      detail: "schema: /courtLists/0 must have required property 'courtHouse'"
    });
  });

  it("should name the root when the failing path is empty", async () => {
    vi.mocked(validateListTypeJson).mockResolvedValue({ isValid: false, errors: [{ instancePath: "", message: "must be array" }], schemaVersion: "1" });
    await expect(validatePayload(CONTENT_JSON, 999, REFERENCE)).resolves.toEqual({ kind: "invalid", detail: "schema: / must be array" });
  });

  it("should fall back to a general detail when the error has no path", async () => {
    vi.mocked(validateListTypeJson).mockResolvedValue({ isValid: false, errors: [{ message: "Validation error: boom" }], schemaVersion: "unknown" });
    await expect(validatePayload(CONTENT_JSON, 999, REFERENCE)).resolves.toEqual({ kind: "invalid", detail: "schema validation failed" });
  });

  it("should not read a detail from errors that are not schema errors", async () => {
    vi.mocked(validateListTypeJson).mockResolvedValue({ isValid: false, errors: ["boom", { instancePath: 7 }], schemaVersion: "1" });
    await expect(validatePayload(CONTENT_JSON, 999, REFERENCE)).resolves.toEqual({ kind: "invalid", detail: "schema validation failed" });
  });

  it("should accept a payload whose list type has no schema", async () => {
    vi.mocked(validateListTypeJson).mockResolvedValue({
      isValid: false,
      errors: [{ message: "No JSON schema available for Civil. This list type does not support JSON uploads." }],
      schemaVersion: "unknown"
    });
    await expect(validatePayload(CONTENT_JSON, 999, REFERENCE)).resolves.toEqual({ kind: "valid" });
  });

  it.each([
    [
      "an IAC",
      "courtLists.0.courtHouse.courtRoom.0.session.0: must have required property 'sessionChannel'",
      "/courtLists/0/courtHouse/courtRoom/0/session/0 must have required property 'sessionChannel'"
    ],
    ["an FTT tax", "0: must have required property 'venuePlatform'", "/0 must have required property 'venuePlatform'"],
    ["a root", "root: must be array", "/ must be array"]
  ])("should name the path and rule of %s string error", async (_, error, detail) => {
    // Arrange
    vi.mocked(validateListTypeJson).mockResolvedValue({ isValid: false, errors: [error], schemaVersion: "1" });

    // Act
    const result = await validatePayload(CONTENT_JSON, 999, REFERENCE);

    // Assert
    expect(result).toEqual({ kind: "invalid", detail: `schema: ${detail}` });
  });

  it("should accept a payload whose list type has no schema when the validator reports it as a string", async () => {
    vi.mocked(validateListTypeJson).mockResolvedValue({
      isValid: false,
      errors: ["No JSON schema available for Business and Property. This list type does not support JSON uploads."],
      schemaVersion: "unknown"
    });
    await expect(validatePayload(CONTENT_JSON, 999, REFERENCE)).resolves.toEqual({ kind: "valid" });
  });
});

describe("parsePayload", () => {
  it("should parse a JSON payload", () => {
    expect(parsePayload(CONTENT)).toEqual({ json: CONTENT_JSON });
  });

  it("should return nothing for a payload that is not JSON", () => {
    expect(parsePayload(Buffer.from("{ nope"))).toBeUndefined();
  });
});

describe("toVerified", () => {
  it("should hash the bytes it is given and keep whether the size was checked", () => {
    // Act
    const verified = toVerified(CONTENT, false);

    // Assert
    expect(verified).toEqual({ kind: "verified", buffer: CONTENT, md5: md5(CONTENT), sha256: expect.stringMatching(/^[0-9a-f]{64}$/), isSizeChecked: false });
  });
});

describe("isReadBackMatch", () => {
  const md5 = createHash("md5").update(CONTENT).digest();

  it.each([
    ["the same size and MD5", { size: CONTENT.length, contentMd5: md5.toString("base64") }, true],
    ["a different size", { size: CONTENT.length - 1, contentMd5: md5.toString("base64") }, false],
    ["a different MD5", { size: CONTENT.length, contentMd5: Buffer.from("other").toString("base64") }, false],
    ["no MD5", { size: CONTENT.length }, false],
    ["no blob", null, false]
  ])("should be %s: %s", (_name, checksum, expected) => {
    expect(isReadBackMatch(checksum, { buffer: CONTENT, md5 })).toBe(expected);
  });
});
