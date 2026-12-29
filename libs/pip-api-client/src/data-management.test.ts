import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadMigrationPublicationFiles, getMigrationPublications, isMigrationPublicationsSourceConfigured } from "./data-management.js";
import { getCachedAccessToken } from "./token-cache.js";

vi.mock("./token-cache.js", () => ({
  getCachedAccessToken: vi.fn()
}));

const ENV = {
  PIP_DATA_MANAGEMENT_URL: "https://pip-data-management.staging.platform.hmcts.net",
  PIP_DATA_MANAGEMENT_SCOPE: "api://data-management-app-id",
  AZURE_TENANT_ID: "tenant-id",
  PIP_API_CLIENT_ID: "client-id",
  PIP_API_CLIENT_SECRET: "client-secret"
};

const PUBLICATIONS = [
  { artefactId: "1b2c3d4e-0000-4000-8000-000000000001", provenance: "MANUAL_UPLOAD", listType: "CIVIL_DAILY_CAUSE_LIST", searchData: [] },
  { artefactId: "1b2c3d4e-0000-4000-8000-000000000002", searchData: null }
];

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

describe("data-management", () => {
  const originalEnv = process.env;
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, ...ENV };
    fetchSpy = vi.spyOn(globalThis, "fetch");
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "token", accessToken: "access-token" });
  });

  afterEach(() => {
    process.env = originalEnv;
    fetchSpy.mockRestore();
    consoleErrorSpy.mockRestore();
    consoleInfoSpy.mockRestore();
    vi.useRealTimers();
  });

  describe("isMigrationPublicationsSourceConfigured", () => {
    it("should return true when the URL, scope and client credentials are set", () => {
      expect(isMigrationPublicationsSourceConfigured()).toBe(true);
    });

    it.each(Object.keys(ENV))("should return false when %s is missing", (name) => {
      // Arrange
      delete process.env[name];

      // Act & Assert
      expect(isMigrationPublicationsSourceConfigured()).toBe(false);
    });

    it.each(["not a url", "ftp://pip-data-management.staging.platform.hmcts.net"])("should return false when the URL is %s", (url) => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = url;

      // Act & Assert
      expect(isMigrationPublicationsSourceConfigured()).toBe(false);
    });
  });

  describe("getMigrationPublications", () => {
    it("should return not-configured without calling PIP when config is missing", async () => {
      // Arrange
      delete process.env.PIP_DATA_MANAGEMENT_URL;

      // Act
      const result = await getMigrationPublications({});

      // Assert
      expect(result).toEqual({ kind: "not-configured" });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("should request the publications with a bearer token, the scope and the filter", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(jsonResponse(PUBLICATIONS));

      // Act
      const result = await getMigrationPublications({ lastReceivedDateFrom: "2026-01-01", lastReceivedDateTo: "2026-01-31" });

      // Assert
      expect(result).toEqual({ kind: "publications", publications: PUBLICATIONS });
      const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];
      expect(url.toString()).toBe(
        "https://pip-data-management.staging.platform.hmcts.net/migration-support/publication?lastReceivedDateFrom=2026-01-01&lastReceivedDateTo=2026-01-31"
      );
      expect(init.headers).toEqual({ Authorization: "Bearer access-token", Accept: "application/json" });
      expect(getCachedAccessToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: "client-id", scope: "api://data-management-app-id/.default" }));
      expect(consoleInfoSpy).toHaveBeenCalledWith(expect.stringContaining("artefacts=2"));
    });

    it("should keep a base path and leave out an empty filter", async () => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = "http://localhost:8090/base/";
      fetchSpy.mockResolvedValue(jsonResponse([]));

      // Act
      await getMigrationPublications({});

      // Assert
      expect((fetchSpy.mock.calls[0] as [URL])[0].toString()).toBe("http://localhost:8090/base/migration-support/publication");
    });

    it("should report a token failure as unavailable", async () => {
      // Arrange
      vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "http-status", status: 400 });

      // Act
      const result = await getMigrationPublications({});

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "token-failure" });
      expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining("reason=token-http-status-400"));
    });

    it.each([401, 403])("should report %s as unauthorised without retrying", async (status) => {
      // Arrange
      fetchSpy.mockResolvedValue(new Response("denied", { status }));

      // Act
      const result = await getMigrationPublications({});

      // Assert
      expect(result).toEqual({ kind: "unauthorised", status });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("should report a 400 as an unexpected response", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(new Response("bad", { status: 400 }));

      // Act & Assert
      await expect(getMigrationPublications({})).resolves.toEqual({ kind: "unexpected-response", status: 400 });
    });

    it("should report a body that is not an array of artefacts as an unexpected response", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(jsonResponse([{ provenance: "SNL" }]));

      // Act & Assert
      await expect(getMigrationPublications({})).resolves.toEqual({ kind: "unexpected-response", status: 200 });
    });

    it("should report a body that is not JSON as an unexpected response", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(new Response("not json", { status: 200 }));

      // Act & Assert
      await expect(getMigrationPublications({})).resolves.toEqual({ kind: "unexpected-response", status: 200 });
    });

    it("should retry a 5xx with backoff, then return the publications", async () => {
      // Arrange
      vi.useFakeTimers();
      fetchSpy.mockResolvedValueOnce(new Response("down", { status: 503 })).mockResolvedValueOnce(jsonResponse(PUBLICATIONS));

      // Act
      const promise = getMigrationPublications({});
      await vi.advanceTimersByTimeAsync(1_000);
      const result = await promise;

      // Assert
      expect(result.kind).toBe("publications");
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it("should honour Retry-After on a 429 and give up after three attempts", async () => {
      // Arrange
      vi.useFakeTimers();
      fetchSpy.mockImplementation(async () => new Response("slow down", { status: 429, headers: { "Retry-After": "5" } }));

      // Act
      const promise = getMigrationPublications({});
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await promise;

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "server-error" });
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    it("should make one attempt only when interactive", async () => {
      // Arrange
      fetchSpy.mockRejectedValue(new TypeError("fetch failed"));

      // Act
      const result = await getMigrationPublications({}, "interactive");

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "network-error" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("should report a timeout as unavailable", async () => {
      // Arrange
      fetchSpy.mockRejectedValue(Object.assign(new Error("timed out"), { name: "TimeoutError" }));

      // Act & Assert
      await expect(getMigrationPublications({}, "interactive")).resolves.toEqual({ kind: "unavailable", reason: "timeout" });
    });

    it("should never log the filter", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(new Response("bad", { status: 400 }));

      // Act
      await getMigrationPublications({ lastReceivedDateFrom: "2026-01-01" });

      // Assert
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("2026-01-01");
    });
  });

  describe("downloadMigrationPublicationFiles", () => {
    let tempDir: string;

    beforeEach(async () => {
      tempDir = await mkdtemp(path.join(os.tmpdir(), "data-management-test-"));
    });

    afterEach(async () => {
      await rm(tempDir, { recursive: true, force: true });
    });

    it("should stream the zip to the destination and return its size", async () => {
      // Arrange
      const destPath = path.join(tempDir, "day.zip");
      fetchSpy.mockResolvedValue(new Response(Buffer.from("zip bytes"), { status: 200, headers: { "Content-Type": "application/zip" } }));

      // Act
      const result = await downloadMigrationPublicationFiles({ lastReceivedDateFrom: "2026-01-02", lastReceivedDateTo: "2026-01-02" }, destPath);

      // Assert
      expect(result).toEqual({ kind: "downloaded", bytes: 9 });
      expect(await readFile(destPath, "utf8")).toBe("zip bytes");
      const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];
      expect(url.pathname).toBe("/migration-support/publication/files");
      expect(url.searchParams.get("lastReceivedDateFrom")).toBe("2026-01-02");
      expect(init.headers).toEqual({ Authorization: "Bearer access-token", Accept: "application/zip" });
    });

    it("should remove the destination and report an unexpected response on a 400", async () => {
      // Arrange
      const destPath = path.join(tempDir, "day.zip");
      fetchSpy.mockResolvedValue(new Response("bad", { status: 400 }));

      // Act
      const result = await downloadMigrationPublicationFiles({}, destPath);

      // Assert
      expect(result).toEqual({ kind: "unexpected-response", status: 400 });
      await expect(stat(destPath)).rejects.toThrow();
    });

    it("should report no-space when the disk is full", async () => {
      // Arrange
      const destPath = path.join(tempDir, "day.zip");
      const body = new ReadableStream({
        start(controller) {
          controller.error(Object.assign(new Error("no space"), { code: "ENOSPC" }));
        }
      });
      fetchSpy.mockResolvedValue(new Response(body, { status: 200 }));

      // Act & Assert
      await expect(downloadMigrationPublicationFiles({}, destPath, { mode: "interactive" })).resolves.toEqual({ kind: "no-space" });
    });

    it("should remove the partial file when the stream breaks", async () => {
      // Arrange
      const destPath = path.join(tempDir, "day.zip");
      fetchSpy.mockImplementation(
        async () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode("partial"));
                controller.error(new Error("socket hang up"));
              }
            }),
            { status: 200 }
          )
      );

      // Act
      const result = await downloadMigrationPublicationFiles({}, destPath, { mode: "interactive" });

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason: "network-error" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      await expect(stat(destPath)).rejects.toThrow();
    });

    it("should report an empty body as an unexpected response", async () => {
      // Arrange
      fetchSpy.mockResolvedValue(new Response(null, { status: 200 }));

      // Act & Assert
      await expect(downloadMigrationPublicationFiles({}, path.join(tempDir, "day.zip"))).resolves.toEqual({ kind: "unexpected-response", status: 200 });
    });

    it("should return not-configured when config is missing", async () => {
      // Arrange
      delete process.env.PIP_DATA_MANAGEMENT_SCOPE;

      // Act & Assert
      await expect(downloadMigrationPublicationFiles({}, path.join(tempDir, "day.zip"))).resolves.toEqual({ kind: "not-configured" });
    });

    it("should refuse a download whose declared length is over the limit without writing it", async () => {
      // Arrange
      const destPath = path.join(tempDir, "day.zip");
      fetchSpy.mockResolvedValue(new Response(Buffer.from("0123456789"), { status: 200, headers: { "Content-Length": "10" } }));

      // Act
      const result = await downloadMigrationPublicationFiles({}, destPath, { maxBytes: 5 });

      // Assert
      expect(result).toEqual({ kind: "too-large", limitBytes: 5 });
      await expect(stat(destPath)).rejects.toThrow();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("should abort the stream and remove the partial file once the limit is passed", async () => {
      // Arrange
      const destPath = path.join(tempDir, "day.zip");
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("0123"));
          controller.enqueue(new TextEncoder().encode("4567"));
          controller.close();
        }
      });
      fetchSpy.mockResolvedValue(new Response(body, { status: 200 }));

      // Act
      const result = await downloadMigrationPublicationFiles({}, destPath, { maxBytes: 6 });

      // Assert
      expect(result).toEqual({ kind: "too-large", limitBytes: 6 });
      await expect(stat(destPath)).rejects.toThrow();
    });

    it("should download a body exactly at the limit", async () => {
      // Arrange
      const destPath = path.join(tempDir, "day.zip");
      fetchSpy.mockResolvedValue(new Response(Buffer.from("012345"), { status: 200 }));

      // Act & Assert
      await expect(downloadMigrationPublicationFiles({}, destPath, { maxBytes: 6 })).resolves.toEqual({ kind: "downloaded", bytes: 6 });
    });

    it("should report aborted, without retrying, when the signal fires", async () => {
      // Arrange
      const controller = new AbortController();
      fetchSpy.mockImplementation(async () => {
        controller.abort();
        throw Object.assign(new Error("aborted"), { name: "AbortError" });
      });

      // Act
      const result = await downloadMigrationPublicationFiles({}, path.join(tempDir, "day.zip"), { signal: controller.signal });

      // Assert
      expect(result).toEqual({ kind: "aborted" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("should not call PIP when the signal has already fired", async () => {
      // Arrange
      const controller = new AbortController();
      controller.abort();

      // Act & Assert
      await expect(downloadMigrationPublicationFiles({}, path.join(tempDir, "day.zip"), { signal: controller.signal })).resolves.toEqual({ kind: "aborted" });
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe("base URL", () => {
    it.each([
      ["plain HTTP to a remote host", "http://pip-data-management.staging.platform.hmcts.net"],
      ["a host that is not pip-data-management", "https://example.com"],
      ["another PIP API", "https://pip-account-management.staging.platform.hmcts.net"],
      ["a look-alike host", "https://pip-data-management.staging.platform.hmcts.net.example.com"],
      ["a URL that does not parse", "not a url"]
    ])("should treat %s as not configured", async (_label, url) => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = url;

      // Act
      const result = await getMigrationPublications({});

      // Assert
      expect(result).toEqual({ kind: "not-configured" });
      expect(isMigrationPublicationsSourceConfigured()).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it.each([
      ["the production host", "https://pip-data-management.platform.hmcts.net"],
      ["an environment host", "https://pip-data-management.test.platform.hmcts.net"],
      ["a local stub over HTTP", "http://127.0.0.1:8090"]
    ])("should accept %s", (_label, url) => {
      // Arrange
      process.env.PIP_DATA_MANAGEMENT_URL = url;

      // Act & Assert
      expect(isMigrationPublicationsSourceConfigured()).toBe(true);
    });
  });
});
