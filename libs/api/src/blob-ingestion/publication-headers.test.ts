import type { IncomingHttpHeaders } from "node:http";
import { ArtefactType } from "@hmcts/publication";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePublicationHeaders } from "./publication-headers.js";

function validHeaders(overrides: IncomingHttpHeaders = {}): IncomingHttpHeaders {
  return {
    "x-provenance": "SNL",
    "x-court-id": "1",
    "x-content-date": "2026-09-14T14:00:00.001Z",
    "x-list-type": "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
    "x-language": "ENGLISH",
    "x-type": "LIST",
    ...overrides
  };
}

describe("parsePublicationHeaders", () => {
  it("should return metadata when all required headers are present", () => {
    // Arrange
    const headers = validHeaders();

    // Act
    const result = parsePublicationHeaders(headers);

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.metadata).toEqual({
      provenance: "SNL",
      courtId: "1",
      contentDate: "2026-09-14T14:00:00.001Z",
      listType: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
      language: "ENGLISH",
      type: ArtefactType.LIST,
      sensitivity: "PUBLIC",
      displayFrom: null,
      displayTo: null,
      sourceArtefactId: null
    });
  });

  it("should default sensitivity to PUBLIC when x-sensitivity is omitted", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders());

    // Assert
    expect(result.metadata?.sensitivity).toBe("PUBLIC");
  });

  it("should keep an explicit sensitivity", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-sensitivity": "CLASSIFIED" }));

    // Assert
    expect(result.metadata?.sensitivity).toBe("CLASSIFIED");
  });

  it("should return null display dates when the optional headers are omitted", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders());

    // Assert
    expect(result.metadata?.displayFrom).toBeNull();
    expect(result.metadata?.displayTo).toBeNull();
  });

  it("should read the display dates when supplied", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-display-from": "2026-09-14T00:00:00.000Z", "x-display-to": "2026-09-20T00:00:00.000Z" }));

    // Assert
    expect(result.metadata?.displayFrom).toBe("2026-09-14T00:00:00.000Z");
    expect(result.metadata?.displayTo).toBe("2026-09-20T00:00:00.000Z");
  });

  it.each([ArtefactType.JUDGEMENTS_AND_OUTCOMES, ArtefactType.GENERAL_PUBLICATION])("should accept the %s type", (type) => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-type": type }));

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.metadata?.type).toBe(type);
  });

  it("should require a list type for a general publication", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-type": ArtefactType.GENERAL_PUBLICATION, "x-list-type": undefined }));

    // Assert
    expect(result.errors).not.toEqual([]);
  });

  describe("a general publication's display from date", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("should default to when it is received", () => {
      // Arrange
      vi.useFakeTimers({ now: new Date("2026-12-03T10:15:00.000Z") });

      // Act
      const result = parsePublicationHeaders(validHeaders({ "x-type": ArtefactType.GENERAL_PUBLICATION }));

      // Assert
      expect(result.metadata?.displayFrom).toBe("2026-12-03T10:15:00.000Z");
      expect(result.metadata?.displayTo).toBeNull();
    });

    it("should keep one that is supplied", () => {
      // Act
      const result = parsePublicationHeaders(validHeaders({ "x-type": ArtefactType.GENERAL_PUBLICATION, "x-display-from": "2026-09-14T00:00:00.000Z" }));

      // Assert
      expect(result.metadata?.displayFrom).toBe("2026-09-14T00:00:00.000Z");
    });
  });

  it("should not default the display from date of a judgements and outcomes publication", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-type": ArtefactType.JUDGEMENTS_AND_OUTCOMES }));

    // Assert
    expect(result.metadata?.displayFrom).toBeNull();
  });

  it("should read the source artefact id when supplied", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-source-artefact-id": "source-123" }));

    // Assert
    expect(result.metadata?.sourceArtefactId).toBe("source-123");
  });

  it("should resolve x-type LCSU", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-type": "LCSU" }));

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.metadata?.type).toBe(ArtefactType.LCSU);
  });

  // The spec notes x-list-type is "only set when x-type is set to LIST", and the incumbent's
  // functional test uploads an LCSU file without it.
  it("should not require x-list-type for an LCSU request", () => {
    // Arrange
    const headers = validHeaders({ "x-type": "LCSU" });
    delete headers["x-list-type"];

    // Act
    const result = parsePublicationHeaders(headers);

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.metadata?.listType).toBeNull();
  });

  it("should keep x-list-type when an LCSU request supplies it", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-type": "LCSU" }));

    // Assert
    expect(result.metadata?.listType).toBe("CIVIL_AND_FAMILY_DAILY_CAUSE_LIST");
  });

  it("should still require x-list-type for a LIST request", () => {
    // Arrange
    const headers = validHeaders({ "x-type": "LIST" });
    delete headers["x-list-type"];

    // Act
    const result = parsePublicationHeaders(headers);

    // Assert
    expect(result.metadata).toBeUndefined();
    expect(result.errors).toEqual([{ field: "x-list-type", message: "x-list-type is mandatory however an empty value is provided" }]);
  });

  it.each([["x-provenance"], ["x-court-id"], ["x-content-date"], ["x-list-type"], ["x-language"], ["x-type"]])(
    "should reject a request missing %s",
    (header) => {
      // Arrange
      const headers = validHeaders();
      delete headers[header];

      // Act
      const result = parsePublicationHeaders(headers);

      // Assert
      expect(result.metadata).toBeUndefined();
      expect(result.errors).toEqual([{ field: header, message: `${header} is mandatory however an empty value is provided` }]);
    }
  );

  it("should treat a blank header value as absent", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-provenance": "   " }));

    // Assert
    expect(result.metadata).toBeUndefined();
    expect(result.errors).toEqual([{ field: "x-provenance", message: "x-provenance is mandatory however an empty value is provided" }]);
  });

  it("should trim header values", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-provenance": "  SNL  " }));

    // Assert
    expect(result.metadata?.provenance).toBe("SNL");
  });

  it("should read the first value when a header is repeated", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-provenance": ["SNL", "PDDA"] as unknown as string }));

    // Assert
    expect(result.metadata?.provenance).toBe("SNL");
  });

  it("should fall back to x-location-id when x-court-id is absent", () => {
    // Arrange
    const headers = validHeaders({ "x-location-id": "42" });
    delete headers["x-court-id"];

    // Act
    const result = parsePublicationHeaders(headers);

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.metadata?.courtId).toBe("42");
  });

  it("should prefer x-court-id over x-location-id when both are present", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-court-id": "1", "x-location-id": "42" }));

    // Assert
    expect(result.metadata?.courtId).toBe("1");
  });

  it.each([["FOO"], ["list"], ["JSON"]])("should reject an unrecognised x-type of %s", (value) => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-type": value }));

    // Assert
    expect(result.metadata).toBeUndefined();
    expect(result.errors).toEqual([
      {
        field: "x-type",
        message: "Unable to parse x-type. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)"
      }
    ]);
  });

  it("should reject an unrecognised x-language", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-language": "FRENCH" }));

    // Assert
    expect(result.errors).toEqual([
      {
        field: "x-language",
        message:
          "Unable to parse x-language. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)"
      }
    ]);
  });

  it.each([["BI_LINGUAL"], ["BILINGUAL"], [" BI_LINGUAL "]])("should accept an x-language of '%s' and store it as BILINGUAL", (value) => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-language": value }));

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.metadata?.language).toBe("BILINGUAL");
  });

  it.each([["bi_lingual"], ["BI-LINGUAL"], ["toString"]])("should reject a near-miss x-language of '%s'", (value) => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-language": value }));

    // Assert
    expect(result.metadata).toBeUndefined();
    expect(result.errors).toEqual([
      {
        field: "x-language",
        message:
          "Unable to parse x-language. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)"
      }
    ]);
  });

  it("should reject an unrecognised x-sensitivity", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-sensitivity": "SECRET" }));

    // Assert
    expect(result.errors).toEqual([
      {
        field: "x-sensitivity",
        message:
          "Unable to parse x-sensitivity. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)"
      }
    ]);
  });

  it("should accept a date-only x-content-date", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-content-date": "2026-09-14" }));

    // Assert
    expect(result.errors).toEqual([]);
    expect(result.metadata?.contentDate).toBe("2026-09-14");
  });

  it("should reject a malformed x-content-date", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-content-date": "14/09/2026" }));

    // Assert
    expect(result.errors).toEqual([
      {
        field: "x-content-date",
        message:
          "Unable to parse x-content-date. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)"
      }
    ]);
  });

  it("should reject a malformed x-display-from", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-display-from": "2026-09-14" }));

    // Assert
    expect(result.errors).toEqual([
      {
        field: "x-display-from",
        message:
          "Unable to parse x-display-from. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)"
      }
    ]);
  });

  it("should reject a malformed x-display-to", () => {
    // Act
    const result = parsePublicationHeaders(validHeaders({ "x-display-to": "not-a-date" }));

    // Assert
    expect(result.errors).toEqual([
      {
        field: "x-display-to",
        message:
          "Unable to parse x-display-to. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)"
      }
    ]);
  });

  // The incumbent throws on the first failure, so only one message is ever reported.
  it("should report a single error even when every required header is missing", () => {
    // Act
    const result = parsePublicationHeaders({});

    // Assert
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toEqual({ field: "x-provenance", message: "x-provenance is mandatory however an empty value is provided" });
  });
});
