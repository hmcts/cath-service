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

vi.mock("@hmcts/migration", () => ({
  stopActiveMigrationRuns: vi.fn(async () => undefined)
}));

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

  it("should register graceful shutdown for the created server, stopping active migration runs on a signal", async () => {
    // Arrange
    vi.resetModules();

    // Act
    await import("./server.js");

    // Assert
    const { registerGracefulShutdown } = await import("@hmcts/web-core");
    const { stopActiveMigrationRuns } = await import("@hmcts/migration");
    expect(registerGracefulShutdown).toHaveBeenCalledWith(mockServer, { onSignal: expect.any(Function) });
    const [, options] = vi.mocked(registerGracefulShutdown).mock.calls.at(-1) ?? [];
    await options?.onSignal?.();
    expect(stopActiveMigrationRuns).toHaveBeenCalledTimes(1);
  });

  it("should log and resolve when stopping migration runs fails", async () => {
    // Arrange
    vi.resetModules();
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await import("./server.js");
    const { registerGracefulShutdown } = await import("@hmcts/web-core");
    const { stopActiveMigrationRuns } = await import("@hmcts/migration");
    vi.mocked(stopActiveMigrationRuns).mockRejectedValueOnce(new Error("db down"));
    const [, options] = vi.mocked(registerGracefulShutdown).mock.calls.at(-1) ?? [];

    // Act
    await options?.onSignal?.();

    // Assert
    expect(consoleErrorSpy).toHaveBeenCalledWith("Failed to stop migration runs:", expect.any(Error));
    consoleErrorSpy.mockRestore();
  });
});
