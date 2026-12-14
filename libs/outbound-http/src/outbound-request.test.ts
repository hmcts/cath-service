import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { discardBody, readJsonBody, readTextBody, sendOutboundRequest } from "./outbound-request.js";

const fetchMock = vi.fn();
const PASSWORD = randomBytes(16).toString("hex");

describe("outbound-request", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  describe("sendOutboundRequest", () => {
    it.each([
      "ftp://example.com/file",
      "data:text/plain,ok",
      "javascript:alert(1)",
      "not a url",
      "",
      `https://user:${PASSWORD}@example.com/path`,
      "https://user@example.com"
    ])("should reject %s without calling fetch", async (url) => {
      const result = await sendOutboundRequest(url, { method: "GET" });

      expect(result).toEqual({ kind: "invalid-url" });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(["http://example.com/path", "https://example.com/path"])("should accept %s", async (url) => {
      fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

      const result = await sendOutboundRequest(url, { method: "GET" });

      expect(result.kind).toBe("response");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("should apply a 30 second timeout signal and disable redirects", async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
      const timeoutSpy = vi.spyOn(AbortSignal, "timeout");

      await sendOutboundRequest("https://example.com/path", { method: "GET", headers: { Authorization: "Bearer abc" } });

      expect(timeoutSpy).toHaveBeenCalledWith(30000);
      const init = fetchMock.mock.calls[0][1];
      expect(init.redirect).toBe("manual");
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init.method).toBe("GET");
      expect(init.headers).toEqual({ Authorization: "Bearer abc" });
    });

    it.each([200, 204, 302, 401, 500])("should pass through status %s", async (status) => {
      fetchMock.mockResolvedValue(new Response(null, { status }));

      const result = await sendOutboundRequest("https://example.com", { method: "GET" });

      expect(result).toMatchObject({ kind: "response", status });
    });

    it("should map a TimeoutError to timeout", async () => {
      fetchMock.mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError"));

      const result = await sendOutboundRequest("https://example.com", { method: "GET" });

      expect(result).toEqual({ kind: "timeout" });
    });

    it("should map any other rejection to network-error with a safe code", async () => {
      const error = new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED 10.0.0.1:443"), { code: "ECONNREFUSED" }) });
      fetchMock.mockRejectedValue(error);

      const result = await sendOutboundRequest("https://example.com", { method: "GET" });

      expect(result).toEqual({ kind: "network-error", code: "ECONNREFUSED" });
    });

    it("should never return error message or cause text", async () => {
      const cause = Object.assign(new Error(`secret-in-cause https://user:${PASSWORD}@example.com`), { code: "contains secret-in-code" });
      fetchMock.mockRejectedValue(new TypeError(`secret-in-message ${PASSWORD}`, { cause }));

      const result = await sendOutboundRequest("https://example.com", { method: "GET" });

      expect(result).toEqual({ kind: "network-error", code: undefined });
      expect(JSON.stringify(result)).not.toContain(PASSWORD);
      expect(JSON.stringify(result)).not.toContain("secret-in");
    });

    it("should handle a non-Error rejection", async () => {
      fetchMock.mockRejectedValue(`boom ${PASSWORD}`);

      const result = await sendOutboundRequest("https://example.com", { method: "GET" });

      expect(result).toEqual({ kind: "network-error", code: undefined });
    });
  });

  describe("readJsonBody", () => {
    it("should return parsed JSON", async () => {
      const result = await readJsonBody(new Response(JSON.stringify({ a: 1 })));

      expect(result).toEqual({ kind: "json", body: { a: 1 } });
    });

    it("should return invalid-body for non-JSON", async () => {
      const result = await readJsonBody(new Response("<html>nope</html>"));

      expect(result).toEqual({ kind: "invalid-body" });
    });

    it("should return timeout when the body read times out", async () => {
      const response = { json: vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError")) } as unknown as Response;

      const result = await readJsonBody(response);

      expect(result).toEqual({ kind: "timeout" });
    });
  });

  describe("readTextBody", () => {
    it("should return the body as text", async () => {
      const result = await readTextBody(new Response("a,b\n1,2\n"), 100);

      expect(result).toEqual({ kind: "text", body: "a,b\n1,2\n" });
    });

    it("should strip a UTF-8 byte order mark", async () => {
      const result = await readTextBody(new Response(new Uint8Array([0xef, 0xbb, 0xbf, 0x61])), 100);

      expect(result).toEqual({ kind: "text", body: "a" });
    });

    it("should return an empty string for a response with no body", async () => {
      const result = await readTextBody(new Response(null, { status: 204 }), 100);

      expect(result).toEqual({ kind: "text", body: "" });
    });

    it("should return too-large without reading when the declared length exceeds the limit", async () => {
      const response = new Response("x".repeat(20), { headers: { "Content-Length": "20" } });
      const cancelSpy = vi.spyOn(response.body as ReadableStream, "cancel");

      const result = await readTextBody(response, 10);

      expect(result).toEqual({ kind: "too-large" });
      expect(cancelSpy).toHaveBeenCalled();
    });

    it("should return too-large when the streamed body exceeds the limit", async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("12345"));
          controller.enqueue(new TextEncoder().encode("67890"));
          controller.enqueue(new TextEncoder().encode("abc"));
          controller.close();
        }
      });

      const result = await readTextBody(new Response(stream), 10);

      expect(result).toEqual({ kind: "too-large" });
    });

    it("should accept a body exactly at the limit", async () => {
      const result = await readTextBody(new Response("1234567890"), 10);

      expect(result).toEqual({ kind: "text", body: "1234567890" });
    });

    it("should return invalid-body for bytes that are not UTF-8", async () => {
      const result = await readTextBody(new Response(new Uint8Array([0xff, 0xfe, 0xfd])), 100);

      expect(result).toEqual({ kind: "invalid-body" });
    });

    it("should return timeout when the body read times out", async () => {
      const stream = new ReadableStream<Uint8Array>({
        pull() {
          throw new DOMException("timeout", "TimeoutError");
        }
      });

      const result = await readTextBody(new Response(stream), 100);

      expect(result).toEqual({ kind: "timeout" });
    });
  });

  describe("discardBody", () => {
    it("should cancel the body stream", async () => {
      const response = new Response("payload");
      const cancelSpy = vi.spyOn(response.body as ReadableStream, "cancel");

      await discardBody(response);

      expect(cancelSpy).toHaveBeenCalled();
    });

    it("should tolerate a missing body", async () => {
      await expect(discardBody(new Response(null, { status: 204 }))).resolves.toBeUndefined();
    });

    it("should swallow a cancel failure", async () => {
      const response = { body: { cancel: vi.fn().mockRejectedValue(new Error("fail")) } } as unknown as Response;

      await expect(discardBody(response)).resolves.toBeUndefined();
    });
  });
});
