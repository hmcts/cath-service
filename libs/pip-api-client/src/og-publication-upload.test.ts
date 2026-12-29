import { sendOutboundRequest } from "@hmcts/outbound-http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOgPublicationUploadConfigured, type OgPublicationUpload, uploadOgPublication } from "./og-publication-upload.js";
import { getCachedAccessToken } from "./token-cache.js";

vi.mock("@hmcts/outbound-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/outbound-http")>();
  return { discardBody: actual.discardBody, readTextBody: actual.readTextBody, sendOutboundRequest: vi.fn() };
});

vi.mock("./token-cache.js", () => ({ getCachedAccessToken: vi.fn() }));

const ACCESS_TOKEN = "eyJ.access.token";
const BASE_URL = "https://pip-data-management.staging.platform.hmcts.net";
const REQUESTER_ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const ARTEFACT_ID = "0b7f3c2e-1a2b-4c3d-8e9f-000000000001";
const CONFIG_ENV = {
  AZURE_TENANT_ID: "tenant-id",
  PIP_API_CLIENT_ID: "client-id",
  PIP_API_CLIENT_SECRET: "client-secret",
  PIP_DATA_MANAGEMENT_SCOPE: "api://data-management-app-id",
  PIP_DATA_MANAGEMENT_URL: BASE_URL,
  PIP_REQUESTER_ID: REQUESTER_ID
};
const PUBLICATION: OgPublicationUpload = {
  provenance: "MANUAL_UPLOAD",
  type: "LIST",
  listType: "CIVIL_DAILY_CAUSE_LIST",
  courtId: "3",
  contentDate: "2026-12-03T00:00:00",
  language: "ENGLISH",
  displayFrom: "2026-12-03T10:00:00",
  displayTo: "2027-01-02T10:00:00",
  payload: '{"document":{}}'
};

function jsonResponse(body: unknown, status: number) {
  return { kind: "response" as const, status, response: new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }) };
}

describe("og-publication-upload", () => {
  const originalEnv = process.env;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, ...CONFIG_ENV };
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "token", accessToken: ACCESS_TOKEN });
    vi.mocked(sendOutboundRequest).mockResolvedValue(jsonResponse({ artefactId: ARTEFACT_ID }, 201));
  });

  afterEach(() => {
    process.env = originalEnv;
    consoleErrorSpy.mockRestore();
  });

  describe("isOgPublicationUploadConfigured", () => {
    it("should be configured with data management and a requester ID", () => {
      expect(isOgPublicationUploadConfigured()).toBe(true);
    });

    it.each([
      ["PIP_REQUESTER_ID", "not-a-uuid"],
      ["PIP_REQUESTER_ID", undefined],
      ["PIP_DATA_MANAGEMENT_URL", undefined]
    ])("should not be configured when %s is %s", (name, value) => {
      process.env = { ...originalEnv, ...CONFIG_ENV, [name]: value };
      if (value === undefined) delete process.env[name];

      expect(isOgPublicationUploadConfigured()).toBe(false);
    });
  });

  describe("uploadOgPublication", () => {
    it("should POST the payload with the publication headers, as the requester, and return the new artefact ID", async () => {
      // Act
      const result = await uploadOgPublication(PUBLICATION);

      // Assert
      expect(result).toEqual({ kind: "uploaded", artefactId: ARTEFACT_ID });
      expect(sendOutboundRequest).toHaveBeenCalledWith(`${BASE_URL}/publication`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ACCESS_TOKEN}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-provenance": "MANUAL_UPLOAD",
          "x-type": "LIST",
          "x-list-type": "CIVIL_DAILY_CAUSE_LIST",
          "x-court-id": "3",
          "x-content-date": "2026-12-03T00:00:00",
          "x-language": "ENGLISH",
          "x-display-from": "2026-12-03T10:00:00",
          "x-display-to": "2027-01-02T10:00:00",
          "x-requester-id": REQUESTER_ID
        },
        body: '{"document":{}}'
      });
    });

    it("should still report an upload whose response has no artefact ID", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue({ kind: "response", status: 201, response: new Response("not json", { status: 201 }) });

      // Act
      const result = await uploadOgPublication(PUBLICATION);

      // Assert
      expect(result).toEqual({ kind: "uploaded", artefactId: undefined });
    });

    it("should return OG CaTH's message for a rejection, without logging it", async () => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue(jsonResponse({ message: "courtLists is required" }, 400));

      // Act
      const result = await uploadOgPublication(PUBLICATION);

      // Assert
      expect(result).toEqual({ kind: "rejected", status: 400, detail: '{"message":"courtLists is required"}' });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "OG CaTH publication upload failed: host=pip-data-management.staging.platform.hmcts.net listType=CIVIL_DAILY_CAUSE_LIST reason=http-status-400"
      );
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("courtLists is required");
    });

    it("should not call OG CaTH when it is not configured", async () => {
      // Arrange
      delete process.env.PIP_REQUESTER_ID;

      // Act
      const result = await uploadOgPublication(PUBLICATION);

      // Assert
      expect(result).toEqual({ kind: "not-configured" });
      expect(sendOutboundRequest).not.toHaveBeenCalled();
    });

    it("should not call OG CaTH when no token can be had", async () => {
      // Arrange
      vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "http-status", status: 401 });

      // Act
      const result = await uploadOgPublication(PUBLICATION);

      // Assert
      expect(result).toEqual({ kind: "token-failure" });
      expect(sendOutboundRequest).not.toHaveBeenCalled();
    });

    it.each([
      [{ kind: "timeout" as const }, { kind: "timeout" }],
      [{ kind: "network-error" as const, code: "ECONNRESET" }, { kind: "network-error" }]
    ])("should report %j", async (failure, expected) => {
      // Arrange
      vi.mocked(sendOutboundRequest).mockResolvedValue(failure);

      // Act
      const result = await uploadOgPublication(PUBLICATION);

      // Assert
      expect(result).toEqual(expected);
    });
  });
});
