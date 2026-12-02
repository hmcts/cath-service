import { deleteBlob } from "@hmcts/azure-blob";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteArtefactBlobs } from "./blob-deletion.js";

vi.mock("@hmcts/azure-blob", () => ({
  CONTAINER: { ARTEFACT: "artefact", FILES: "files", PUBLICATIONS: "publications" },
  deleteBlob: vi.fn()
}));

describe("deleteArtefactBlobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should delete the raw, legacy, PDF and Excel files for each artefact", async () => {
    // Arrange
    vi.mocked(deleteBlob).mockResolvedValue(true);

    // Act
    await deleteArtefactBlobs([{ artefactId: "a-1", sourceArtefactId: "upload.docx" }]);

    // Assert
    expect(vi.mocked(deleteBlob).mock.calls).toEqual([
      ["a-1", "artefact"],
      ["a-1.docx", "artefact"],
      ["a-1.pdf", "publications"],
      ["a-1.xlsx", "publications"]
    ]);
  });

  it("should fall back to a .pdf legacy name when the source file has no extension", async () => {
    // Arrange
    vi.mocked(deleteBlob).mockResolvedValue(false);

    // Act
    await deleteArtefactBlobs([
      { artefactId: "a-1", sourceArtefactId: null },
      { artefactId: "a-2", sourceArtefactId: "no-extension" }
    ]);

    // Assert
    expect(deleteBlob).toHaveBeenCalledWith("a-1.pdf", "artefact");
    expect(deleteBlob).toHaveBeenCalledWith("a-2.pdf", "artefact");
  });

  it("should count only the files that existed, per container", async () => {
    // Arrange
    vi.mocked(deleteBlob).mockImplementation(async (name) => name === "a-1" || name === "a-1.pdf");

    // Act
    const result = await deleteArtefactBlobs([{ artefactId: "a-1", sourceArtefactId: "x.json" }]);

    // Assert
    expect(result).toEqual({ artefact: 1, publications: 1, failures: [] });
  });

  it("should report an artefact whose files could not all be deleted and still count the others", async () => {
    // Arrange
    vi.mocked(deleteBlob).mockImplementation(async (name) => {
      if (name === "a-2.xlsx") throw new Error("Storage unavailable");
      return true;
    });

    // Act
    const result = await deleteArtefactBlobs([
      { artefactId: "a-1", sourceArtefactId: null },
      { artefactId: "a-2", sourceArtefactId: null }
    ]);

    // Assert
    expect(result.failures).toEqual([{ artefactId: "a-2", error: "publications/a-2.xlsx: Storage unavailable" }]);
    expect(result.artefact).toBe(4);
    expect(result.publications).toBe(3);
    expect(console.error).toHaveBeenCalled();
  });

  it("should process artefacts in batches", async () => {
    // Arrange
    let inFlight = 0;
    let maxInFlight = 0;
    vi.mocked(deleteBlob).mockImplementation(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return true;
    });
    const artefacts = Array.from({ length: 25 }, (_, index) => ({ artefactId: `a-${index}`, sourceArtefactId: null }));

    // Act
    const result = await deleteArtefactBlobs(artefacts);

    // Assert
    expect(deleteBlob).toHaveBeenCalledTimes(100);
    expect(maxInFlight).toBeLessThanOrEqual(40);
    expect(result.artefact).toBe(50);
  });

  it("should return zero counts for no artefacts", async () => {
    // Act & Assert
    await expect(deleteArtefactBlobs([])).resolves.toEqual({ artefact: 0, publications: 0, failures: [] });
  });
});
