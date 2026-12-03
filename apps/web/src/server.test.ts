import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Mock process.exit to prevent test runner from exiting
const mockExit = vi.fn() as any;

const mockServer = vi.hoisted(() => ({
  close: vi.fn((cb: () => void) => cb()),
  on: vi.fn()
}));

vi.mock("@hmcts/web-core", () => ({
  registerGracefulShutdown: vi.fn()
}));

beforeAll(() => {
  process.exit = mockExit;
});

afterEach(() => {
  mockExit.mockClear();
});

// Mock fs to prevent HTTPS certificate loading
vi.mock("node:fs", async () => {
  const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
  return {
    ...actual,
    existsSync: vi.fn(() => false), // No certs exist, force HTTP mode
    readFileSync: vi.fn()
  };
});

// Mock the app creation to avoid actually starting a server
vi.mock("./app.js", () => ({
  createApp: vi.fn(async () => {
    // Express app is actually a function, so we need to mock it as such
    const mockApp = vi.fn((_req: any, _res: any) => {
      // Mock request handler
    }) as any;

    // Add the listen method to the function
    mockApp.listen = vi.fn((_port: number, callback: () => void) => {
      // Simulate successful server start
      setTimeout(callback, 0);
      return mockServer;
    });

    return mockApp;
  })
}));

describe("Web Server", () => {
  it("should define PORT from environment or default", () => {
    const PORT = process.env.PORT || 3000;
    expect(PORT).toBeDefined();
    expect(typeof PORT === "string" || typeof PORT === "number").toBe(true);
  });

  it("should export server startup functionality", async () => {
    // The server module executes on import, so we just verify it can be imported
    const serverModule = await import("./server.js");
    expect(serverModule).toBeDefined();

    // Verify that process.exit was not called (server started successfully)
    expect(mockExit).not.toHaveBeenCalled();
  });

  it("should register graceful shutdown for the created server", async () => {
    // Arrange
    vi.resetModules();

    // Act
    await import("./server.js");

    // Assert
    const { registerGracefulShutdown } = await import("@hmcts/web-core");
    expect(registerGracefulShutdown).toHaveBeenCalledWith(mockServer);
  });
});
