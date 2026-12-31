import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServer: vi.fn(),
  listen: vi.fn(),
  createProxyServer: vi.fn(),
  proxyOn: vi.fn(),
  proxyWeb: vi.fn()
}));

vi.mock("node:http", () => ({
  default: { createServer: mocks.createServer }
}));

vi.mock("http-proxy", () => ({
  default: { createProxyServer: mocks.createProxyServer }
}));

describe("health-server", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    mocks.createServer.mockReturnValue({ listen: mocks.listen });
    mocks.createProxyServer.mockReturnValue({ on: mocks.proxyOn, web: mocks.proxyWeb });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("when Prisma Studio is disabled", () => {
    it("should return 404 for / when ENABLE_PRISMA_STUDIO is unset", async () => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", undefined);
      const handler = await loadHandler();
      const res = createResponse();

      // Act
      handler(createRequest("/"), res);

      // Assert
      expect(res.writeHead).toHaveBeenCalledWith(404, { "Content-Type": "text/plain" });
      expect(res.end).toHaveBeenCalledWith("Not Found");
      expect(mocks.createProxyServer).not.toHaveBeenCalled();
      expect(mocks.proxyWeb).not.toHaveBeenCalled();
    });

    it.each(["false", "TRUE", "1", ""])("should return 404 for / when ENABLE_PRISMA_STUDIO is %j", async (value) => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", value);
      const handler = await loadHandler();
      const res = createResponse();

      // Act
      handler(createRequest("/"), res);

      // Assert
      expect(res.writeHead).toHaveBeenCalledWith(404, { "Content-Type": "text/plain" });
      expect(mocks.createProxyServer).not.toHaveBeenCalled();
    });

    it.each(["/health/liveness", "/health/readiness"])("should return 200 for %s", async (url) => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", undefined);
      const handler = await loadHandler();
      const res = createResponse();

      // Act
      handler(createRequest(url), res);

      // Assert
      expect(res.writeHead).toHaveBeenCalledWith(200, { "Content-Type": "text/plain" });
      expect(res.end).toHaveBeenCalledWith("OK");
    });

    it("should listen on port 5555 and log that Studio is disabled", async () => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", undefined);
      await loadHandler();
      const onListening = mocks.listen.mock.calls[0][2] as () => void;

      // Act
      onListening();

      // Assert
      expect(mocks.listen).toHaveBeenCalledWith(5555, "0.0.0.0", expect.any(Function));
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining("Prisma Studio disabled"));
    });
  });

  describe("when Prisma Studio is enabled", () => {
    it.each(["/health/liveness", "/health/readiness"])("should return 200 for %s without proxying", async (url) => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", "true");
      const handler = await loadHandler();
      const res = createResponse();

      // Act
      handler(createRequest(url), res);

      // Assert
      expect(res.writeHead).toHaveBeenCalledWith(200, { "Content-Type": "text/plain" });
      expect(mocks.proxyWeb).not.toHaveBeenCalled();
    });

    it("should proxy / to Prisma Studio", async () => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", "true");
      const handler = await loadHandler();
      const req = createRequest("/");
      const res = createResponse();

      // Act
      handler(req, res);

      // Assert
      expect(mocks.createProxyServer).toHaveBeenCalledWith({ target: "http://localhost:5556" });
      expect(mocks.proxyWeb).toHaveBeenCalledWith(req, res);
      expect(res.writeHead).not.toHaveBeenCalled();
    });

    it("should return 502 when the proxy errors", async () => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", "true");
      await loadHandler();
      const [event, onError] = mocks.proxyOn.mock.calls[0];
      const res = createResponse();

      // Act
      onError(new Error("ECONNREFUSED"), createRequest("/"), res);

      // Assert
      expect(event).toBe("error");
      expect(res.writeHead).toHaveBeenCalledWith(502, { "Content-Type": "text/plain" });
      expect(res.end).toHaveBeenCalledWith("Prisma Studio unavailable");
    });

    it("should log that it forwards to Prisma Studio", async () => {
      // Arrange
      vi.stubEnv("ENABLE_PRISMA_STUDIO", "true");
      await loadHandler();
      const onListening = mocks.listen.mock.calls[0][2] as () => void;

      // Act
      onListening();

      // Assert
      expect(console.log).toHaveBeenCalledWith(expect.stringContaining("forwarding to Prisma Studio on 5556"));
    });
  });
});

async function loadHandler(): Promise<RequestListener> {
  await import("./health-server.mjs");
  return mocks.createServer.mock.calls[0][0] as RequestListener;
}

function createRequest(url: string) {
  return { url } as IncomingMessage;
}

function createResponse() {
  return { writeHead: vi.fn(), end: vi.fn() } as unknown as ServerResponse & {
    writeHead: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
  };
}
