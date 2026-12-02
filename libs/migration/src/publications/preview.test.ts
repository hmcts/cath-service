import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFixturePublicationSource, FIXTURE_ARTEFACT_ID_PREFIX } from "./fixture-source.js";
import { checkForNewPublications, previewPublicationMigration } from "./preview.js";
import { loadPublicationReferenceData } from "./reference-data.js";
import { PublicationSourceUnavailableError } from "./source.js";
import { createPublicationSource } from "./source-factory.js";
import { findExistingArtefacts, findSupersedeKeyHolders } from "./target-queries.js";

vi.mock("./source-factory.js", () => ({ createPublicationSource: vi.fn() }));
vi.mock("./reference-data.js", () => ({ loadPublicationReferenceData: vi.fn() }));
vi.mock("./target-queries.js", () => ({ findExistingArtefacts: vi.fn(), findSupersedeKeyHolders: vi.fn() }));

const REFERENCE = {
  locationIds: new Set([1, 2]),
  listTypeIdByName: new Map([
    ["CIVIL_AND_FAMILY_DAILY_CAUSE_LIST", 901],
    ["CIVIL_DAILY_CAUSE_LIST", 902],
    ["INTERIM_APPLICATIONS_DAILY_CAUSE_LIST", 903],
    ["FTT_TAX_WEEKLY_HEARING_LIST", 904]
  ]),
  listTypes: []
};
const ALL = { scope: "ALL" as const, sourceSystems: [], includeExpired: false };

function id(number: string) {
  return `${FIXTURE_ARTEFACT_ID_PREFIX}${number}`;
}

describe("preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createPublicationSource).mockReturnValue(createFixturePublicationSource());
    vi.mocked(loadPublicationReferenceData).mockResolvedValue(REFERENCE);
    vi.mocked(findExistingArtefacts).mockResolvedValue(new Map());
    vi.mocked(findSupersedeKeyHolders).mockResolvedValue(new Map());
  });

  describe("previewPublicationMigration", () => {
    it("should count the selected artefacts, payloads, flat files and payload size", async () => {
      // Act
      const result = await previewPublicationMigration(ALL);

      // Assert
      expect(result).toEqual({ kind: "ready", counts: { artefacts: 18, jsonPayloads: 16, flatFiles: 2, payloadKb: expect.any(Number) } });
    });

    it("should preview an individual publication with its expected payload and mapping errors", async () => {
      // Act
      const result = await previewPublicationMigration({ scope: "INDIVIDUAL", artefactId: id("09") });

      // Assert
      expect(result).toMatchObject({
        kind: "ready",
        counts: { artefacts: 1, jsonPayloads: 1, flatFiles: 0 },
        publication: {
          artefactId: id("09"),
          listType: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
          locationId: "1",
          provenance: "PDDA",
          sensitivity: "INTERNAL",
          isExpired: false,
          mappingErrors: [{ reason: "UNMAPPED_SENSITIVITY", detail: "sensitivity INTERNAL" }],
          payload: { fileType: "JSON", fileName: id("09") }
        }
      });
    });

    it("should preview an expired flat file", async () => {
      // Act
      const expired = await previewPublicationMigration({ scope: "INDIVIDUAL", artefactId: id("05") });
      const flatFile = await previewPublicationMigration({ scope: "INDIVIDUAL", artefactId: id("02") });

      // Assert
      expect(expired).toMatchObject({ publication: { isExpired: true, mappingErrors: [] } });
      expect(flatFile).toMatchObject({
        counts: { flatFiles: 1 },
        publication: { isFlatFile: true, payload: { fileType: "FLAT_FILE", fileName: "e2e-migration-flat-file.pdf" } }
      });
    });

    it("should not find an individual publication that is not in OG CaTH", async () => {
      await expect(previewPublicationMigration({ scope: "INDIVIDUAL", artefactId: "1b2c3d4e-0000-4000-8000-000000000099" })).resolves.toEqual({
        kind: "not-found"
      });
    });

    it("should report not configured and unavailable", async () => {
      // Arrange
      vi.mocked(createPublicationSource).mockReturnValueOnce(undefined);

      // Act & Assert
      await expect(previewPublicationMigration(ALL)).resolves.toEqual({ kind: "not-configured" });
      vi.mocked(createPublicationSource).mockReturnValueOnce({
        fetchPublications: async () => {
          throw new PublicationSourceUnavailableError("unreachable");
        },
        fetchPublicationFiles: vi.fn()
      });
      await expect(previewPublicationMigration(ALL)).resolves.toEqual({ kind: "unavailable", reason: "unreachable" });
    });

    it("should report a timeout separately, so the page can say OG CaTH was too slow", async () => {
      // Arrange
      vi.mocked(createPublicationSource).mockReturnValue({
        fetchPublications: async () => {
          throw new PublicationSourceUnavailableError("timeout");
        },
        fetchPublicationFiles: vi.fn()
      });

      // Act & Assert
      await expect(previewPublicationMigration(ALL)).resolves.toEqual({ kind: "unavailable", reason: "timeout" });
    });

    it("should fetch with the interactive limits", async () => {
      // Arrange
      const fetchPublications = vi.fn(async () => []);
      vi.mocked(createPublicationSource).mockReturnValue({ fetchPublications, fetchPublicationFiles: vi.fn() });

      // Act
      await previewPublicationMigration(ALL);

      // Assert
      expect(fetchPublications).toHaveBeenCalledWith("interactive");
    });

    it("should rethrow an unexpected error", async () => {
      vi.mocked(createPublicationSource).mockReturnValue({
        fetchPublications: async () => {
          throw new Error("boom");
        },
        fetchPublicationFiles: vi.fn()
      });
      await expect(previewPublicationMigration(ALL)).rejects.toThrow("boom");
    });
  });

  describe("checkForNewPublications", () => {
    it("should count what is not yet in AI CaTH, newer in OG CaTH, already there or cannot be mapped", async () => {
      // Arrange
      vi.mocked(findExistingArtefacts).mockResolvedValue(
        new Map([
          [id("01"), new Date("2026-11-30T00:00:00Z")],
          [id("02"), new Date("2026-11-01T00:00:00Z")]
        ])
      );
      vi.mocked(findSupersedeKeyHolders).mockResolvedValue(new Map([["2|902|2031-01-03|BILINGUAL|SNL", "ai-own-id"]]));

      // Act
      const result = await checkForNewPublications(ALL);

      // Assert
      expect(result).toEqual({
        kind: "checked",
        counts: { selected: 18, notInAiCath: 9, newerInOgCath: 1, alreadyInAiCath: 2, cannotBeMapped: 6, payloadKb: expect.any(Number) }
      });
      expect(vi.mocked(findExistingArtefacts).mock.calls[0][0]).toHaveLength(12);
    });

    it("should apply the selected filters", async () => {
      // Act
      const result = await checkForNewPublications({ scope: "ALL", sourceSystems: ["MANUAL_UPLOAD"], includeExpired: true });

      // Assert
      expect(result).toMatchObject({ kind: "checked", counts: { selected: 8, notInAiCath: 7, cannotBeMapped: 1 } });
    });

    it("should report unavailable without counting anything", async () => {
      // Arrange
      vi.mocked(createPublicationSource).mockReturnValue({
        fetchPublications: async () => {
          throw new PublicationSourceUnavailableError("not-authorised");
        },
        fetchPublicationFiles: vi.fn()
      });

      // Act & Assert
      await expect(checkForNewPublications(ALL)).resolves.toEqual({ kind: "unavailable", reason: "unreachable" });
      expect(findExistingArtefacts).not.toHaveBeenCalled();
    });
  });
});
