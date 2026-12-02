import { validateListTypeJson } from "@hmcts/list-types-common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ArtefactContext, processArtefact } from "./artefact-processing.js";
import { deleteBlobs, readBackup, restoreBlob, uploadVerified } from "./blob-copy.js";
import { md5 } from "./file-verification.js";
import { type MappingResult, mapPublication } from "./mapping.js";
import { applyPayloadTransforms } from "./payload-transforms.js";
import type { PublicationReferenceData } from "./reference-data.js";
import type { FileBundle, ManifestEntry, ManifestFile, SourcePublication } from "./source.js";
import { finaliseMigratedArtefact, findArtefactSnapshot, restoreArtefactSnapshot, writeMigratedArtefact } from "./target-queries.js";

vi.mock("@hmcts/list-types-common", () => ({ validateListTypeJson: vi.fn() }));
vi.mock("./payload-transforms.js", () => ({ applyPayloadTransforms: vi.fn() }));
vi.mock("./blob-copy.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./blob-copy.js")>()),
  uploadVerified: vi.fn(),
  deleteBlobs: vi.fn(),
  readBackup: vi.fn(),
  restoreBlob: vi.fn()
}));
vi.mock("./target-queries.js", () => ({
  writeMigratedArtefact: vi.fn(),
  findArtefactSnapshot: vi.fn(),
  finaliseMigratedArtefact: vi.fn(),
  restoreArtefactSnapshot: vi.fn()
}));

const ID = "1b2c3d4e-0000-4000-8000-000000000001";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const STAGING = `migration-staging/${RUN_ID}`;
const EARLIER_RECEIVED = new Date("2026-06-01T00:00:00Z");
const JSON_PAYLOAD = Buffer.from('{"courtLists":[]}');
const PDF = Buffer.from("%PDF");
const EXCEL = Buffer.from("PK");
const REFERENCE: PublicationReferenceData = {
  locationIds: new Set([240]),
  listTypeIdByName: new Map([["CIVIL_DAILY_CAUSE_LIST", 999]]),
  listTypes: [{ id: 999, name: "CIVIL_DAILY_CAUSE_LIST", friendlyName: "Civil" }]
};
const CONTENTS: Record<string, Buffer> = {
  [`artefact/${ID}`]: JSON_PAYLOAD,
  [`publications/${ID}.pdf`]: PDF,
  [`publications/${ID}.xlsx`]: EXCEL,
  [`publications/${ID}_cy.pdf`]: PDF
};

function publication(overrides: Partial<SourcePublication> = {}): SourcePublication {
  return {
    artefactId: ID,
    provenance: "SNL",
    type: "LIST",
    sensitivity: "PUBLIC",
    language: "ENGLISH",
    listType: "CIVIL_DAILY_CAUSE_LIST",
    locationId: "240",
    contentDate: "2026-06-10T00:00:00Z",
    displayFrom: "2026-06-09T00:00:00Z",
    displayTo: "2099-01-01T00:00:00Z",
    lastReceivedDate: "2026-06-09T10:00:00Z",
    isFlatFile: false,
    payload: `https://pipsa.blob.core.windows.net/artefact/${ID}`,
    searchData: [{ caseNumber: "C1" }],
    ...overrides
  };
}

function file(fileType: string, name: string, container: string, content: Buffer, overrides: Partial<ManifestFile> = {}): ManifestFile {
  return { fileName: name, fileType, status: "FOUND", size: content.length, path: `${container}/${name}`, ...overrides };
}

const jsonFile = (overrides: Partial<ManifestFile> = {}) => file("JSON", ID, "artefact", JSON_PAYLOAD, overrides);
const pdfFile = (overrides: Partial<ManifestFile> = {}) => file("PDF", `${ID}.pdf`, "publications", PDF, overrides);
const excelFile = (overrides: Partial<ManifestFile> = {}) => file("EXCEL", `${ID}.xlsx`, "publications", EXCEL, overrides);
const welshPdfFile = () => file("ADDITIONAL_PDF", `${ID}_cy.pdf`, "publications", PDF);

function entry(files: ManifestFile[]): ManifestEntry {
  return { artefactId: ID, files };
}

const bundle: FileBundle = {
  manifest: [],
  readEntry: async (path) => {
    const content = CONTENTS[path];
    if (!content) throw new Error("missing");
    return content;
  },
  dispose: async () => undefined
};

function context(overrides: Partial<ArtefactContext> = {}): ArtefactContext {
  return { runId: RUN_ID, bundle, reference: REFERENCE, existing: new Map(), keyHolders: new Map(), isDryRun: false, ...overrides };
}

function plan(overrides: Partial<SourcePublication> = {}): MappingResult {
  return mapPublication(publication(overrides), REFERENCE);
}

function uploadedNames() {
  return vi.mocked(uploadVerified).mock.calls.map(([target]) => `${target.container}/${target.name}`);
}

function deletedNames() {
  return vi.mocked(deleteBlobs).mock.calls.flatMap(([targets]) => targets.map((target) => `${target.container}/${target.name}`));
}

// Upload fails for these blob names (container/name), succeeds for the rest
function failUploadsOf(...names: string[]) {
  vi.mocked(uploadVerified).mockImplementation(async (target) => !names.includes(`${target.container}/${target.name}`));
}

function update() {
  return context({ existing: new Map([[ID, EARLIER_RECEIVED]]) });
}

describe("processArtefact", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(validateListTypeJson).mockResolvedValue({ isValid: true, errors: [], schemaVersion: "1" });
    vi.mocked(applyPayloadTransforms).mockImplementation((_listTypeName, payload) => ({ payload, applied: [] }));
    vi.mocked(uploadVerified).mockResolvedValue(true);
    vi.mocked(writeMigratedArtefact).mockResolvedValue();
    vi.mocked(findArtefactSnapshot).mockResolvedValue({
      fields: { ...(plan() as Extract<MappingResult, { kind: "mapped" }>).artefact, sensitivity: "PUBLIC", lastReceivedDate: EARLIER_RECEIVED },
      search: [{ caseNumber: "OLD", caseName: null }]
    });
    vi.mocked(readBackup).mockImplementation(async (target) => Buffer.from(`earlier ${target.name}`));
    vi.mocked(restoreBlob).mockResolvedValue(true);
    vi.mocked(finaliseMigratedArtefact).mockResolvedValue();
    vi.mocked(restoreArtefactSnapshot).mockResolvedValue();
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("should copy and verify every file before writing the artefact, then count it migrated", async () => {
    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile(), excelFile(), welshPdfFile()]), context());

    // Assert
    expect(uploadedNames()).toEqual([`artefact/${ID}`, `publications/${ID}.pdf`, `publications/${ID}.xlsx`]);
    expect(writeMigratedArtefact).toHaveBeenCalledWith(expect.objectContaining({ artefactId: ID, listTypeId: 999 }), [{ caseNumber: "C1", caseName: null }]);
    expect(vi.mocked(writeMigratedArtefact).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(uploadVerified).mock.invocationCallOrder[2]);
    expect(outcome).toEqual({
      artefact: { kind: "migrated" },
      files: [{ kind: "migrated" }, { kind: "migrated" }, { kind: "migrated" }, { kind: "skipped", reason: "ADDITIONAL_PDF_NOT_SUPPORTED" }],
      failures: [],
      notes: [],
      bytes: JSON_PAYLOAD.length + PDF.length * 2 + EXCEL.length,
      bytesCopied: JSON_PAYLOAD.length + PDF.length + EXCEL.length,
      checksumOnlyFiles: 0
    });
    expect(deleteBlobs).not.toHaveBeenCalled();
  });

  it("should validate but upload and write nothing in a dry run, counting what would be copied", async () => {
    // Act
    const outcome = await processArtefact(
      ID,
      plan(),
      entry([jsonFile(), pdfFile({ status: "NOT_FOUND", path: null, size: null })]),
      context({ isDryRun: true })
    );

    // Assert
    expect(uploadVerified).not.toHaveBeenCalled();
    expect(writeMigratedArtefact).not.toHaveBeenCalled();
    expect(validateListTypeJson).toHaveBeenCalled();
    expect(outcome).toEqual({
      artefact: { kind: "migrated" },
      files: [{ kind: "migrated" }, { kind: "skipped", reason: "NOT_IN_OG_CATH" }],
      failures: [],
      notes: [],
      bytes: JSON_PAYLOAD.length,
      bytesCopied: JSON_PAYLOAD.length,
      checksumOnlyFiles: 0
    });
  });

  it("should fail an artefact that cannot be mapped, skipping its files, without reading them", async () => {
    // Act
    const outcome = await processArtefact(ID, plan({ sensitivity: "INTERNAL" }), entry([jsonFile(), pdfFile()]), context());

    // Assert
    expect(outcome).toEqual({
      artefact: { kind: "failed" },
      files: [
        { kind: "skipped", reason: "ARTEFACT_NOT_MIGRATED" },
        { kind: "skipped", reason: "ARTEFACT_NOT_MIGRATED" }
      ],
      failures: [{ recordType: "ARTEFACT", sourceId: ID, reason: "UNMAPPED_SENSITIVITY", detail: "sensitivity INTERNAL" }],
      notes: [],
      bytes: JSON_PAYLOAD.length + PDF.length,
      bytesCopied: 0,
      checksumOnlyFiles: 0
    });
    expect(validateListTypeJson).not.toHaveBeenCalled();
  });

  it("should fail an artefact missing from its day's manifest", async () => {
    const outcome = await processArtefact(ID, plan(), undefined, context());
    expect(outcome.failures).toEqual([{ recordType: "ARTEFACT", sourceId: ID, reason: "FILE_MISSING", detail: "not in the manifest" }]);
  });

  it("should say which days were searched when an artefact is missing after the wider search", async () => {
    const outcome = await processArtefact(ID, plan(), undefined, context({ missingDetail: "not in the manifest for 2026-06-08 to 2026-06-10" }));
    expect(outcome.failures[0].detail).toBe("not in the manifest for 2026-06-08 to 2026-06-10");
  });

  it("should migrate a file OG CaTH gave no size for, counting it as checked by checksum only", async () => {
    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile({ size: null }), pdfFile()]), context());

    // Assert
    expect(outcome.artefact).toEqual({ kind: "migrated" });
    expect(outcome.files).toEqual([{ kind: "migrated" }, { kind: "migrated" }]);
    expect(outcome.checksumOnlyFiles).toBe(1);
  });

  it("should skip an artefact already in AI CaTH that OG CaTH has not received since", async () => {
    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), context({ existing: new Map([[ID, new Date("2026-06-09T10:00:00Z")]]) }));

    // Assert
    expect(outcome.artefact).toEqual({ kind: "skipped", reason: "ALREADY_IN_AI_CATH" });
    expect(outcome.files).toEqual([
      { kind: "skipped", reason: "ALREADY_IN_AI_CATH" },
      { kind: "skipped", reason: "ALREADY_IN_AI_CATH" }
    ]);
    expect(uploadVerified).not.toHaveBeenCalled();
  });

  it("should skip an artefact whose publication AI CaTH holds under another ID", async () => {
    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), context({ keyHolders: new Map([["240|999|2026-06-10|ENGLISH|SNL", "ai-own-id"]]) }));

    // Assert
    expect(outcome.artefact).toEqual({ kind: "skipped", reason: "SAME_PUBLICATION_IN_AI_CATH" });
    expect(writeMigratedArtefact).not.toHaveBeenCalled();
  });

  it.each([
    ["no payload in the manifest", [pdfFile()], "FILE_MISSING", "no payload in the manifest"],
    ["a payload OG CaTH could not find", [jsonFile({ status: "NOT_FOUND", path: null, size: null })], "FILE_MISSING", "not found in OG CaTH"],
    ["a payload of the wrong size", [jsonFile({ size: 1 })], "FILE_SIZE_MISMATCH", `expected 1 bytes, got ${JSON_PAYLOAD.length}`]
  ])("should fail an artefact with %s, uploading nothing", async (_name, files, reason, detail) => {
    // Act
    const outcome = await processArtefact(ID, plan(), entry(files), context());

    // Assert
    expect(outcome.artefact).toEqual({ kind: "failed" });
    expect(outcome.failures).toEqual([{ recordType: "ARTEFACT", sourceId: ID, reason, detail }]);
    expect(uploadVerified).not.toHaveBeenCalled();
    expect(writeMigratedArtefact).not.toHaveBeenCalled();
  });

  it("should fail a JSON payload that fails its list type's schema", async () => {
    // Arrange
    vi.mocked(validateListTypeJson).mockResolvedValue({
      isValid: false,
      errors: [{ instancePath: "/courtLists", message: "must NOT be empty" }],
      schemaVersion: "1"
    });

    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), context());

    // Assert
    expect(outcome.failures).toEqual([{ recordType: "ARTEFACT", sourceId: ID, reason: "INVALID_PAYLOAD", detail: "schema: /courtLists must NOT be empty" }]);
  });

  it("should copy a flat file without validating it as JSON", async () => {
    // Arrange
    const flatFile = file("FLAT_FILE", `${ID}.pdf`, "publications", PDF);

    // Act
    const outcome = await processArtefact(ID, plan({ isFlatFile: true, sourceArtefactId: "list.pdf" }), entry([flatFile]), context());

    // Assert
    expect(outcome.artefact).toEqual({ kind: "migrated" });
    expect(validateListTypeJson).not.toHaveBeenCalled();
    expect(uploadedNames()).toEqual([`artefact/${ID}`]);
  });

  it("should fail an artefact whose payload does not read back, removing the new blob and writing nothing", async () => {
    // Arrange
    vi.mocked(uploadVerified).mockResolvedValueOnce(false);

    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), context());

    // Assert
    expect(outcome.artefact).toEqual({ kind: "failed" });
    expect(outcome.failures[0]).toMatchObject({
      reason: "FILE_VERIFY_FAILED",
      detail: expect.stringMatching(/^read-back did not match \(sha256 [0-9a-f]{64}\)$/)
    });
    expect(deleteBlobs).toHaveBeenCalledWith([{ container: "artefact", name: ID }]);
    expect(writeMigratedArtefact).not.toHaveBeenCalled();
  });

  it("should still migrate an artefact whose PDF does not read back, reporting the PDF and removing it", async () => {
    // Arrange
    vi.mocked(uploadVerified).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), context());

    // Assert
    expect(outcome.artefact).toEqual({ kind: "migrated" });
    expect(outcome.files).toEqual([{ kind: "migrated" }, { kind: "failed" }]);
    expect(outcome.failures).toEqual([expect.objectContaining({ recordType: "FILE", sourceId: `${ID}.pdf`, reason: "FILE_VERIFY_FAILED" })]);
    expect(deleteBlobs).toHaveBeenCalledWith([expect.objectContaining({ name: `${ID}.pdf` })]);
    expect(outcome.bytesCopied).toBe(JSON_PAYLOAD.length);
  });

  it("should remove every uploaded blob of a new artefact when the database write fails", async () => {
    // Arrange
    vi.mocked(writeMigratedArtefact).mockRejectedValue(new Error("db down"));

    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), context());

    // Assert
    expect(outcome.artefact).toEqual({ kind: "failed" });
    expect(outcome.failures).toEqual([{ recordType: "ARTEFACT", sourceId: ID, reason: "WRITE_FAILED", detail: undefined }]);
    expect(outcome.files).toEqual([
      { kind: "skipped", reason: "ARTEFACT_NOT_MIGRATED" },
      { kind: "skipped", reason: "ARTEFACT_NOT_MIGRATED" }
    ]);
    expect(deleteBlobs).toHaveBeenCalledWith([expect.objectContaining({ name: ID }), expect.objectContaining({ name: `${ID}.pdf` })]);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("db down");
  });

  describe("an artefact left out on purpose", () => {
    it("should skip it for its exclusion reason and note why, without reading its files", async () => {
      // Act
      const outcome = await processArtefact(ID, plan({ locationId: "999" }), entry([jsonFile(), pdfFile()]), context());

      // Assert
      expect(outcome).toEqual({
        artefact: { kind: "skipped", reason: "TEST_LOCATION" },
        files: [
          { kind: "skipped", reason: "ARTEFACT_NOT_MIGRATED" },
          { kind: "skipped", reason: "ARTEFACT_NOT_MIGRATED" }
        ],
        failures: [],
        notes: [{ recordType: "ARTEFACT", sourceId: ID, kind: "NOT_MIGRATED", reason: "TEST_LOCATION", detail: "location 999" }],
        bytes: JSON_PAYLOAD.length + PDF.length,
        bytesCopied: 0,
        checksumOnlyFiles: 0
      });
      expect(validateListTypeJson).not.toHaveBeenCalled();
      expect(uploadVerified).not.toHaveBeenCalled();
    });
  });

  describe("a payload transformed so AI CaTH's schema accepts it", () => {
    const TRANSFORMED = { courtLists: [{ courtHouse: { courtRoom: [{ courtRoomName: "" }] } }] };
    const TRANSFORMED_BYTES = Buffer.from(JSON.stringify(TRANSFORMED));

    beforeEach(() => {
      vi.mocked(applyPayloadTransforms).mockReturnValue({ payload: TRANSFORMED, applied: ["COP_COURT_ROOM_NAME"] });
    });

    it("should validate, upload and read back the transformed bytes, and note the transform", async () => {
      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), context());

      // Assert
      expect(applyPayloadTransforms).toHaveBeenCalledWith("CIVIL_DAILY_CAUSE_LIST", { courtLists: [] });
      expect(validateListTypeJson).toHaveBeenCalledWith(expect.any(String), TRANSFORMED, REFERENCE.listTypes);
      const [, uploaded] = vi.mocked(uploadVerified).mock.calls[0];
      expect(uploaded.buffer).toEqual(TRANSFORMED_BYTES);
      expect(uploaded.md5).toEqual(md5(TRANSFORMED_BYTES));
      expect(outcome.artefact).toEqual({ kind: "migrated" });
      expect(outcome.bytesCopied).toBe(TRANSFORMED_BYTES.length);
      expect(outcome.notes).toEqual([{ recordType: "ARTEFACT", sourceId: ID, kind: "TRANSFORMED", reason: "COP_COURT_ROOM_NAME" }]);
    });

    it("should note the transform in a dry run too, uploading nothing", async () => {
      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), context({ isDryRun: true }));

      // Assert
      expect(uploadVerified).not.toHaveBeenCalled();
      expect(outcome.notes).toEqual([expect.objectContaining({ kind: "TRANSFORMED", reason: "COP_COURT_ROOM_NAME" })]);
    });

    it("should stage and then replace with the transformed bytes when updating an artefact", async () => {
      // Act
      await processArtefact(ID, plan({ lastReceivedDate: "2026-06-09T10:00:00Z" }), entry([jsonFile()]), update());

      // Assert
      const uploads = vi.mocked(uploadVerified).mock.calls.map(([target, verified]) => [target.name, verified.buffer.toString()]);
      expect(uploads).toEqual([
        [`${STAGING}/${ID}`, TRANSFORMED_BYTES.toString()],
        [ID, TRANSFORMED_BYTES.toString()]
      ]);
    });

    it("should fail the read-back against the transformed bytes and note nothing", async () => {
      // Arrange
      vi.mocked(uploadVerified).mockResolvedValue(false);

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), context());

      // Assert
      expect(outcome.failures).toEqual([
        expect.objectContaining({ reason: "FILE_VERIFY_FAILED", detail: expect.stringMatching(/^read-back did not match \(sha256 [0-9a-f]{64}\)$/) })
      ]);
      expect(outcome.notes).toEqual([]);
    });

    it("should name the transforms applied when the payload is still invalid", async () => {
      // Arrange
      vi.mocked(validateListTypeJson).mockResolvedValue({
        isValid: false,
        errors: [{ instancePath: "/courtLists", message: "must be array" }],
        schemaVersion: "1"
      });

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), context());

      // Assert
      expect(outcome.failures).toEqual([
        expect.objectContaining({ reason: "INVALID_PAYLOAD", detail: "schema: /courtLists must be array (after COP_COURT_ROOM_NAME)" })
      ]);
      expect(uploadVerified).not.toHaveBeenCalled();
    });
  });

  it("should upload OG CaTH's exact bytes when no transform applies", async () => {
    // Act
    await processArtefact(ID, plan(), entry([jsonFile()]), context());

    // Assert
    const [, uploaded] = vi.mocked(uploadVerified).mock.calls[0];
    expect(uploaded.buffer).toBe(JSON_PAYLOAD);
  });

  it("should fail a payload that is not JSON without transforming or validating it", async () => {
    // Arrange
    const notJson = Buffer.from("{ nope");

    // Act
    const outcome = await processArtefact(
      ID,
      plan(),
      entry([file("JSON", ID, "artefact", notJson)]),
      context({ bundle: { ...bundle, readEntry: vi.fn(async () => notJson) } })
    );

    // Assert
    expect(outcome.failures).toEqual([expect.objectContaining({ reason: "INVALID_PAYLOAD", detail: "not valid JSON" })]);
    expect(applyPayloadTransforms).not.toHaveBeenCalled();
    expect(validateListTypeJson).not.toHaveBeenCalled();
  });

  describe("an update of an artefact already in AI CaTH", () => {
    it("should stage and verify the new files, write the row holding back two fields, then replace the files and finish the row", async () => {
      // Act
      const outcome = await processArtefact(ID, plan({ sensitivity: "PRIVATE" }), entry([jsonFile(), pdfFile()]), update());

      // Assert
      expect(outcome.artefact).toEqual({ kind: "migrated" });
      expect(outcome.files).toEqual([{ kind: "migrated" }, { kind: "migrated" }]);
      expect(uploadedNames()).toEqual([`artefact/${STAGING}/${ID}`, `publications/${STAGING}/${ID}.pdf`, `artefact/${ID}`, `publications/${ID}.pdf`]);
      expect(writeMigratedArtefact).toHaveBeenCalledWith(
        expect.objectContaining({ artefactId: ID, sensitivity: "PRIVATE" }),
        [{ caseNumber: "C1", caseName: null }],
        {
          sensitivity: "PRIVATE",
          lastReceivedDate: EARLIER_RECEIVED
        }
      );
      const liveUploadOrder = vi.mocked(uploadVerified).mock.invocationCallOrder[2];
      expect(vi.mocked(writeMigratedArtefact).mock.invocationCallOrder[0]).toBeLessThan(liveUploadOrder);
      expect(vi.mocked(finaliseMigratedArtefact).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(uploadVerified).mock.invocationCallOrder[3]);
      expect(deletedNames()).toEqual([`artefact/${STAGING}/${ID}`, `publications/${STAGING}/${ID}.pdf`, `publications/${ID}.xlsx`]);
      expect(restoreBlob).not.toHaveBeenCalled();
    });

    it.each([
      ["tightened", "PUBLIC", "CLASSIFIED", "CLASSIFIED"],
      ["loosened", "CLASSIFIED", "PUBLIC", "CLASSIFIED"],
      ["unknown in AI CaTH", "SECRET", "PUBLIC", "SECRET"]
    ])("should hold the row at the more restrictive sensitivity until the files are replaced when it is %s", async (_name, current, incoming, held) => {
      // Arrange
      vi.mocked(findArtefactSnapshot).mockResolvedValue({ fields: { sensitivity: current, lastReceivedDate: EARLIER_RECEIVED } as never, search: [] });

      // Act
      await processArtefact(ID, plan({ sensitivity: incoming }), entry([jsonFile()]), update());

      // Assert
      expect(vi.mocked(writeMigratedArtefact).mock.calls[0][2]).toEqual({ sensitivity: held, lastReceivedDate: EARLIER_RECEIVED });
      expect(finaliseMigratedArtefact).toHaveBeenCalledWith(expect.objectContaining({ sensitivity: incoming }));
    });

    it("should leave AI CaTH as it was when the staged payload does not verify", async () => {
      // Arrange
      failUploadsOf(`artefact/${STAGING}/${ID}`);

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), update());

      // Assert
      expect(outcome.failures).toEqual([expect.objectContaining({ recordType: "ARTEFACT", reason: "FILE_VERIFY_FAILED" })]);
      expect(uploadedNames()).toEqual([`artefact/${STAGING}/${ID}`]);
      expect(deletedNames()).toEqual([`artefact/${STAGING}/${ID}`]);
      expect(writeMigratedArtefact).not.toHaveBeenCalled();
    });

    it("should keep AI CaTH's PDF, and report the new one, when the staged PDF does not verify", async () => {
      // Arrange
      failUploadsOf(`publications/${STAGING}/${ID}.pdf`);

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), update());

      // Assert
      expect(outcome.artefact).toEqual({ kind: "migrated" });
      expect(outcome.failures).toEqual([expect.objectContaining({ recordType: "FILE", sourceId: `${ID}.pdf`, reason: "FILE_VERIFY_FAILED" })]);
      expect(uploadedNames()).not.toContain(`publications/${ID}.pdf`);
      expect(deletedNames()).not.toContain(`publications/${ID}.pdf`);
      expect(readBackup).toHaveBeenCalledTimes(1);
    });

    it("should keep AI CaTH's PDF when OG CaTH lists one it cannot supply", async () => {
      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile({ status: "NOT_FOUND", path: null, size: null })]), update());

      // Assert
      expect(outcome.artefact).toEqual({ kind: "migrated" });
      expect(outcome.failures).toEqual([]);
      expect(outcome.files).toContainEqual({ kind: "skipped", reason: "NOT_IN_OG_CATH" });
      expect(deletedNames()).not.toContain(`publications/${ID}.pdf`);
      expect(deletedNames()).toContain(`publications/${ID}.xlsx`);
    });

    it.each([
      [
        "AI CaTH's current row cannot be read",
        () => vi.mocked(findArtefactSnapshot).mockRejectedValue(new Error("db down")),
        "AI CaTH's current copy could not be read, so it was left as it was"
      ],
      [
        "AI CaTH's current file cannot be read",
        () => vi.mocked(readBackup).mockRejectedValue(new Error("blob down")),
        "AI CaTH's current copy could not be read, so it was left as it was"
      ],
      [
        "the row has gone from AI CaTH",
        () => vi.mocked(findArtefactSnapshot).mockResolvedValue(null),
        "no longer in AI CaTH; it is migrated as new on the next run"
      ],
      ["the row cannot be written", () => vi.mocked(writeMigratedArtefact).mockRejectedValue(new Error("db down")), undefined]
    ])("should remove only the staged copies, and touch none of AI CaTH's files, when %s", async (_name, arrange, detail) => {
      // Arrange
      arrange();

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), update());

      // Assert
      expect(outcome.failures).toEqual([{ recordType: "ARTEFACT", sourceId: ID, reason: "WRITE_FAILED", detail }]);
      expect(uploadedNames()).toEqual([`artefact/${STAGING}/${ID}`, `publications/${STAGING}/${ID}.pdf`]);
      expect(deletedNames()).toEqual([`artefact/${STAGING}/${ID}`, `publications/${STAGING}/${ID}.pdf`]);
      expect(finaliseMigratedArtefact).not.toHaveBeenCalled();
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("down");
    });

    it("should put back AI CaTH's payload and row when the new payload cannot replace it", async () => {
      // Arrange
      failUploadsOf(`artefact/${ID}`);

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), update());

      // Assert
      expect(outcome.failures).toEqual([
        expect.objectContaining({ recordType: "ARTEFACT", reason: "FILE_VERIFY_FAILED", detail: expect.stringContaining("AI CaTH's earlier version was kept") })
      ]);
      expect(restoreBlob).toHaveBeenCalledWith({ container: "artefact", name: ID }, Buffer.from(`earlier ${ID}`));
      expect(restoreArtefactSnapshot).toHaveBeenCalledWith(ID, expect.objectContaining({ search: [{ caseNumber: "OLD", caseName: null }] }));
      expect(uploadedNames()).not.toContain(`publications/${ID}.pdf`);
      expect(finaliseMigratedArtefact).not.toHaveBeenCalled();
      expect(deletedNames()).toEqual([`artefact/${STAGING}/${ID}`, `publications/${STAGING}/${ID}.pdf`]);
    });

    it("should say so when AI CaTH's payload or row cannot be put back", async () => {
      // Arrange
      failUploadsOf(`artefact/${ID}`);
      vi.mocked(restoreBlob).mockResolvedValue(false);
      vi.mocked(restoreArtefactSnapshot).mockRejectedValue(new Error("db down"));

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), update());

      // Assert
      expect(outcome.failures[0].detail).toContain("AI CaTH's earlier file could not be put back");
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("could not restore an artefact"));
    });

    it("should put back AI CaTH's PDF, and report the new one, when the new PDF cannot replace it", async () => {
      // Arrange
      failUploadsOf(`publications/${ID}.pdf`);

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile(), pdfFile()]), update());

      // Assert
      expect(outcome.artefact).toEqual({ kind: "migrated" });
      expect(outcome.failures).toEqual([expect.objectContaining({ recordType: "FILE", sourceId: `${ID}.pdf`, reason: "FILE_VERIFY_FAILED" })]);
      expect(restoreBlob).toHaveBeenCalledWith(expect.objectContaining({ name: `${ID}.pdf` }), Buffer.from(`earlier ${ID}.pdf`));
      expect(finaliseMigratedArtefact).toHaveBeenCalled();
    });

    it("should leave the update to be tried again when the row cannot be finished", async () => {
      // Arrange
      vi.mocked(finaliseMigratedArtefact).mockRejectedValue(new Error("db down"));

      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), update());

      // Assert
      expect(outcome.failures).toEqual([
        { recordType: "ARTEFACT", sourceId: ID, reason: "WRITE_FAILED", detail: "the update was not finished; it is tried again on the next run" }
      ]);
      expect(deletedNames()).toEqual([`artefact/${STAGING}/${ID}`]);
      expect(restoreBlob).not.toHaveBeenCalled();
    });

    it("should upload and write nothing for an update in a dry run", async () => {
      // Act
      const outcome = await processArtefact(ID, plan(), entry([jsonFile()]), context({ existing: new Map([[ID, EARLIER_RECEIVED]]), isDryRun: true }));

      // Assert
      expect(outcome.artefact).toEqual({ kind: "migrated" });
      expect(uploadVerified).not.toHaveBeenCalled();
      expect(findArtefactSnapshot).not.toHaveBeenCalled();
    });
  });

  it("should report a file of a type AI CaTH has no slot for", async () => {
    // Act
    const outcome = await processArtefact(ID, plan(), entry([jsonFile(), file("THUMBNAIL", "thumb.png", "publications", PDF)]), context());

    // Assert
    expect(outcome.failures).toEqual([
      { recordType: "FILE", sourceId: "thumb.png", parentSourceId: ID, reason: "FILE_ERROR", detail: "file type THUMBNAIL not supported" }
    ]);
  });
});
