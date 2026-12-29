import { sendOutboundRequest } from "@hmcts/outbound-http";
import { isOgPublicationUploadConfigured, uploadOgPublication } from "@hmcts/pip-api-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOgTestUploadEnabled, OG_TEST_PUBLICATIONS, uploadOgTestPublications } from "./og-test-upload.js";

vi.mock("@hmcts/outbound-http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/outbound-http")>()),
  sendOutboundRequest: vi.fn()
}));
vi.mock("@hmcts/pip-api-client", () => ({ isOgPublicationUploadConfigured: vi.fn(), uploadOgPublication: vi.fn() }));

const TEST_DATA_URL = "https://raw.githubusercontent.com/hmcts/pip-data-management/master/src/integrationTest/resources/data/";
// 10:30 in London (BST is not in force in December)
const NOW = new Date("2026-12-03T10:30:15Z");

function fileResponse(body: string, status = 200) {
  return { kind: "response" as const, status, response: new Response(body, { status }) };
}

describe("og-test-upload", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    vi.mocked(sendOutboundRequest).mockImplementation(async () => fileResponse('{"document":{}}'));
    vi.mocked(uploadOgPublication).mockResolvedValue({ kind: "uploaded", artefactId: "og-1" });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("OG_TEST_PUBLICATIONS", () => {
    it("should upload each strategic list type with test data once, and nothing deprecated or non-strategic", () => {
      const listTypes = OG_TEST_PUBLICATIONS.map(({ listType }) => listType);

      expect(listTypes).toHaveLength(21);
      expect(new Set(listTypes).size).toBe(listTypes.length);
      expect(listTypes).not.toContain("SSCS_DAILY_LIST");
      expect(OG_TEST_PUBLICATIONS.every(({ file }) => !/invalid|newlines|non-strategic/i.test(file))).toBe(true);
    });
  });

  describe("isOgTestUploadEnabled", () => {
    it("should be enabled only when switched on and OG CaTH uploads are configured", () => {
      vi.mocked(isOgPublicationUploadConfigured).mockReturnValue(true);
      process.env.MIGRATION_OG_TEST_UPLOAD_ENABLED = "true";
      expect(isOgTestUploadEnabled()).toBe(true);

      process.env.MIGRATION_OG_TEST_UPLOAD_ENABLED = "false";
      expect(isOgTestUploadEnabled()).toBe(false);

      delete process.env.MIGRATION_OG_TEST_UPLOAD_ENABLED;
      expect(isOgTestUploadEnabled()).toBe(false);

      process.env.MIGRATION_OG_TEST_UPLOAD_ENABLED = "true";
      vi.mocked(isOgPublicationUploadConfigured).mockReturnValue(false);
      expect(isOgTestUploadEnabled()).toBe(false);
    });
  });

  describe("uploadOgTestPublications", () => {
    it("should publish each list type's test data to court 138 as a manual upload for today, displayed for 30 days", async () => {
      // Act
      const results = await uploadOgTestPublications(NOW);

      // Assert
      expect(results).toHaveLength(OG_TEST_PUBLICATIONS.length);
      expect(results.every(({ outcome, artefactId }) => outcome === "UPLOADED" && artefactId === "og-1")).toBe(true);
      expect(uploadOgPublication).toHaveBeenCalledWith({
        provenance: "MANUAL_UPLOAD",
        type: "LIST",
        listType: "CIVIL_DAILY_CAUSE_LIST",
        courtId: "138",
        language: "ENGLISH",
        contentDate: "2026-12-03T00:00:00",
        displayFrom: "2026-12-03T10:30:15",
        displayTo: "2027-01-02T10:30:15",
        payload: '{"document":{}}'
      });
      expect(sendOutboundRequest).toHaveBeenCalledWith(
        `${TEST_DATA_URL}civil-daily-cause-list/civilDailyCauseList.json`,
        expect.objectContaining({ method: "GET" })
      );
    });

    it("should fetch a test data file shared by two list types once", async () => {
      // Act
      await uploadOgTestPublications(NOW);

      // Assert
      const fetched = vi.mocked(sendOutboundRequest).mock.calls.map(([url]) => url);
      expect(fetched.filter((url) => url.endsWith("sjp-press-list/sjpPressList.json"))).toHaveLength(1);
      expect(fetched).toHaveLength(new Set(OG_TEST_PUBLICATIONS.map(({ file }) => file)).size);
    });

    it("should use London time for the content and display dates", async () => {
      // Act: 23:30 UTC on 30 June is 00:30 on 1 July in London
      await uploadOgTestPublications(new Date("2026-06-30T23:30:00Z"));

      // Assert
      expect(vi.mocked(uploadOgPublication).mock.calls[0][0]).toMatchObject({ contentDate: "2026-07-01T00:00:00", displayFrom: "2026-07-01T00:30:00" });
    });

    it("should report each list type's outcome, carrying on after a failure", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockImplementation(async (url) => {
        if (url.endsWith("civilDailyCauseList.json")) return fileResponse("", 404);
        if (url.endsWith("copDailyCauseList.json")) return fileResponse("{ not json");
        return fileResponse('{"document":{}}');
      });
      vi.mocked(uploadOgPublication).mockImplementation(async ({ listType }) => {
        if (listType === "ET_DAILY_LIST") return { kind: "rejected", status: 400, detail: "venueName is required" };
        if (listType === "FAMILY_DAILY_CAUSE_LIST") return { kind: "token-failure" };
        return { kind: "uploaded", artefactId: "og-1" };
      });

      // Act
      const results = await uploadOgTestPublications(NOW);

      // Assert
      const byListType = Object.fromEntries(results.map((result) => [result.listType, result]));
      expect(byListType.CIVIL_DAILY_CAUSE_LIST).toMatchObject({ outcome: "FETCH_FAILED", detail: "HTTP 404" });
      expect(byListType.COP_DAILY_CAUSE_LIST).toMatchObject({ outcome: "FETCH_FAILED", detail: "not valid JSON" });
      expect(byListType.ET_DAILY_LIST).toEqual({
        listType: "ET_DAILY_LIST",
        file: "et-daily-list/etDailyList.json",
        outcome: "REJECTED",
        status: 400,
        detail: "venueName is required"
      });
      expect(byListType.FAMILY_DAILY_CAUSE_LIST).toMatchObject({ outcome: "UNAVAILABLE", detail: "token-failure" });
      expect(byListType.SJP_PUBLIC_LIST).toMatchObject({ outcome: "UPLOADED" });
      expect(uploadOgPublication).toHaveBeenCalledTimes(OG_TEST_PUBLICATIONS.length - 2);
    });

    it("should report GitHub being unreachable", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue({ kind: "network-error", code: "ENOTFOUND" });

      // Act
      const results = await uploadOgTestPublications(NOW);

      // Assert
      expect(results.every(({ outcome, detail }) => outcome === "FETCH_FAILED" && detail === "network-error")).toBe(true);
      expect(uploadOgPublication).not.toHaveBeenCalled();
    });
  });
});
