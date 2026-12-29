import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import yazl from "yazl";
import { EntryChecksumError, FileBundleError } from "./source.js";
import { openZipFileBundle, type ZipLimits } from "./zip-file-bundle.js";

const LIMITS: ZipLimits = { maxEntries: 100, maxEntryBytes: 1024, maxTotalUncompressedBytes: 4096 };

const MANIFEST = [
  {
    artefactId: "a1",
    files: [{ fileName: "a1", fileType: "JSON", status: "FOUND", size: 13, path: "artefact/a1" }]
  }
];

function buildZip(entries: [name: string, content: string][], options: { compress?: boolean } = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const zip = new yazl.ZipFile();
    for (const [name, content] of entries) {
      if (name.endsWith("/")) zip.addEmptyDirectory(name);
      else zip.addBuffer(Buffer.from(content), name, { compress: options.compress ?? true });
    }
    zip.end();
    const chunks: Buffer[] = [];
    zip.outputStream.on("data", (chunk: Buffer) => chunks.push(chunk));
    zip.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
    zip.outputStream.on("error", reject);
  });
}

describe("openZipFileBundle", () => {
  let tempDir: string;
  let zipPath: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "zip-bundle-test-"));
    zipPath = path.join(tempDir, "day.zip");
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("should read the manifest first and each entry by its path, then remove the zip on dispose", async () => {
    // Arrange
    await writeFile(
      zipPath,
      await buildZip([
        ["artefact/a1", '{"list":true}'],
        ["publications/", ""],
        ["manifest.json", JSON.stringify(MANIFEST)]
      ])
    );

    // Act
    const bundle = await openZipFileBundle(zipPath, LIMITS);
    const entry = await bundle.readEntry("artefact/a1");
    await bundle.dispose();

    // Assert
    expect(bundle.manifest).toEqual(MANIFEST);
    expect(entry.toString()).toBe('{"list":true}');
    await expect(stat(zipPath)).rejects.toThrow();
  });

  it("should reject an entry that is not in the zip", async () => {
    // Arrange
    await writeFile(zipPath, await buildZip([["manifest.json", JSON.stringify(MANIFEST)]]));
    const bundle = await openZipFileBundle(zipPath, LIMITS);

    // Act & Assert
    await expect(bundle.readEntry("artefact/missing")).rejects.toBeInstanceOf(FileBundleError);
    await bundle.dispose();
  });

  it("should reject an entry whose CRC-32 does not match its bytes", async () => {
    // Arrange
    const zip = await buildZip(
      [
        ["artefact/a1", "ORIGINAL-CONTENT"],
        ["manifest.json", JSON.stringify(MANIFEST)]
      ],
      { compress: false }
    );
    const offset = zip.indexOf("ORIGINAL-CONTENT");
    zip.write("TAMPERED-CONTENT", offset);
    await writeFile(zipPath, zip);
    const bundle = await openZipFileBundle(zipPath, LIMITS);

    // Act & Assert
    await expect(bundle.readEntry("artefact/a1")).rejects.toBeInstanceOf(EntryChecksumError);
    await bundle.dispose();
  });

  it.each([
    ["has no manifest", async () => buildZip([["artefact/a1", "{}"]]), "no manifest.json in the zip"],
    ["has a manifest that is not JSON", async () => buildZip([["manifest.json", "{ nope"]]), "manifest.json is not JSON"],
    [
      "has a manifest of the wrong shape",
      async () => buildZip([["manifest.json", JSON.stringify([{ artefactId: "a1", files: [{ fileType: "JSON" }] }])]]),
      "manifest.json is not a list of artefacts"
    ],
    [
      "has a manifest that is not a list",
      async () => buildZip([["manifest.json", JSON.stringify({ artefactId: "a1" })]]),
      "manifest.json is not a list of artefacts"
    ],
    ["is not a zip", async () => Buffer.from("this is not a zip file at all"), "corrupt zip"]
  ])("should fail and remove the zip when it %s", async (_name, build, detail) => {
    // Arrange
    await writeFile(zipPath, await build());

    // Act
    const error = await openZipFileBundle(zipPath, LIMITS).catch((caught: unknown) => caught);

    // Assert
    expect(error).toBeInstanceOf(FileBundleError);
    expect((error as FileBundleError).detail).toBe(detail);
    await expect(readFile(zipPath)).rejects.toThrow();
  });

  it.each([
    ["has more entries than allowed", { maxEntries: 2 }, "more than 2 entries in the zip"],
    ["has an entry larger than allowed", { maxEntryBytes: 10 }, "an entry is larger than 10 bytes"],
    ["has entries larger in total than allowed", { maxTotalUncompressedBytes: 100 }, "the entries come to more than 100 bytes"]
  ])("should fail with the limit reason, before reading any entry, when the zip %s", async (_name, limit, detail) => {
    // Arrange
    await writeFile(
      zipPath,
      await buildZip([
        ["artefact/a1", "x".repeat(60)],
        ["artefact/a2", "y".repeat(60)],
        ["manifest.json", JSON.stringify(MANIFEST)]
      ])
    );

    // Act
    const error = await openZipFileBundle(zipPath, { ...LIMITS, ...limit }).catch((caught: unknown) => caught);

    // Assert
    expect(error).toBeInstanceOf(FileBundleError);
    expect((error as FileBundleError).detail).toBe(detail);
    expect((error as FileBundleError).reason).toBe("FILE_LIMIT_EXCEEDED");
    expect((error as FileBundleError).isFatal).toBe(false);
    await expect(readFile(zipPath)).rejects.toThrow();
  });
});
