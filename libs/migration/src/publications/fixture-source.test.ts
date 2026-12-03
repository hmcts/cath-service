import { describe, expect, it } from "vitest";
import { createFixturePublicationSource, FIXTURE_ARTEFACT_ID_PREFIX } from "./fixture-source.js";
import { EntryChecksumError, FileBundleError } from "./source.js";

describe("createFixturePublicationSource", () => {
  it("should give 19 artefacts with IDs the E2E cleanup can find, received over three days", async () => {
    // Act
    const publications = await createFixturePublicationSource().fetchPublications();

    // Assert
    expect(publications).toHaveLength(19);
    expect(publications.every(({ artefactId }) => artefactId.startsWith(FIXTURE_ARTEFACT_ID_PREFIX) && artefactId.length === 36)).toBe(true);
    expect(new Set(publications.map(({ lastReceivedDate }) => lastReceivedDate?.slice(0, 10)))).toEqual(new Set(["2026-11-02", "2026-11-03", "2026-11-04"]));
  });

  it("should return copies, so a caller cannot change the fixture", async () => {
    // Arrange
    const source = createFixturePublicationSource();
    const [first] = await source.fetchPublications();
    first.provenance = "CHANGED";

    // Act
    const [again] = await source.fetchPublications();

    // Assert
    expect(again.provenance).toBe("MANUAL_UPLOAD");
  });

  it("should bundle only the day's artefacts, with sizes and paths for the files OG CaTH found", async () => {
    // Act
    const bundle = await createFixturePublicationSource().fetchPublicationFiles({ from: "2026-11-02", to: "2026-11-02" }, "run");

    // Assert
    expect(bundle.manifest.map(({ artefactId }) => artefactId.slice(-2))).toEqual(["01", "02", "03"]);
    const [json] = bundle.manifest[0].files;
    expect(json).toMatchObject({ fileType: "JSON", status: "FOUND", path: `artefact/${FIXTURE_ARTEFACT_ID_PREFIX}01` });
    expect((await bundle.readEntry(json.path as string)).length).toBe(json.size);
    await bundle.dispose();
  });

  it("should leave out the size and path of a file OG CaTH did not find, and refuse to read it", async () => {
    // Arrange
    const bundle = await createFixturePublicationSource().fetchPublicationFiles({ from: "2026-11-04", to: "2026-11-04" }, "run");
    const missingPdf = bundle.manifest.find(({ artefactId }) => artefactId.endsWith("13"))?.files[1];

    // Act & Assert
    expect(missingPdf).toMatchObject({ fileType: "PDF", status: "NOT_FOUND", size: null, path: null });
    await expect(bundle.readEntry(`publications/${FIXTURE_ARTEFACT_ID_PREFIX}13.pdf`)).rejects.toBeInstanceOf(FileBundleError);
    await expect(bundle.readEntry("artefact/unknown")).rejects.toBeInstanceOf(FileBundleError);
  });

  it("should fail the CRC-32 check of the corrupt fixture", async () => {
    // Arrange
    const bundle = await createFixturePublicationSource().fetchPublicationFiles({ from: "2026-11-04", to: "2026-11-04" }, "run");

    // Act & Assert
    await expect(bundle.readEntry(`artefact/${FIXTURE_ARTEFACT_ID_PREFIX}15`)).rejects.toBeInstanceOf(EntryChecksumError);
  });

  it("should give an empty bundle for a day with nothing received", async () => {
    const bundle = await createFixturePublicationSource().fetchPublicationFiles({ from: "2020-01-01", to: "2020-01-01" }, "run");
    expect(bundle.manifest).toEqual([]);
  });

  it("should include every day in a range", async () => {
    const bundle = await createFixturePublicationSource().fetchPublicationFiles({ from: "2026-11-01", to: "2026-11-03" }, "run");
    expect(bundle.manifest).toHaveLength(7);
  });
});
