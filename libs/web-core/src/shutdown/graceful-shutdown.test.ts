import type http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CLOSE_DELAY_MS = 10_000;
const DRAIN_TIMEOUT_MS = 90_000;

let signalHandlers: Map<string, () => void>;
let trackBackgroundTask: typeof import("./background-tasks.js").trackBackgroundTask;
let registerGracefulShutdown: typeof import("./graceful-shutdown.js").registerGracefulShutdown;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  ({ trackBackgroundTask } = await import("./background-tasks.js"));
  ({ registerGracefulShutdown } = await import("./graceful-shutdown.js"));

  signalHandlers = new Map();
  const originalOn = process.on.bind(process);
  vi.spyOn(process, "on").mockImplementation(((event: string, listener: () => void) => {
    if (event === "SIGTERM" || event === "SIGINT") {
      signalHandlers.set(event, listener);
      return process;
    }
    return originalOn(event, listener);
  }) as typeof process.on);
  vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("registerGracefulShutdown", () => {
  it("should wait 10s on SIGTERM, close the server, wait for a pending task and then exit with 0", async () => {
    // Arrange
    const server = createStubServer();
    const task = deferred();
    trackBackgroundTask(task.promise, "processPublication artefactId=a-1");
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGTERM")?.();
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS - 1);
    const closeCallsBeforeDelay = vi.mocked(server.close).mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);
    const closeCallsAfterDelay = vi.mocked(server.close).mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    const exitCallsWhileTaskPending = vi.mocked(process.exit).mock.calls.length;
    task.resolve();
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(closeCallsBeforeDelay).toBe(0);
    expect(closeCallsAfterDelay).toBe(1);
    expect(exitCallsWhileTaskPending).toBe(0);
    expect(process.exit).toHaveBeenCalledWith(0);
    expect(server.closeAllConnections).not.toHaveBeenCalled();
    expect(console.log).toHaveBeenCalledWith("SIGTERM signal received: closing HTTP server with 1 background tasks running");
    expect(console.log).toHaveBeenCalledWith("HTTP server closed and all background tasks finished");
  });

  it("should close all connections, log the pending tasks and exit with 0 when the deadline is reached", async () => {
    // Arrange
    const server = createStubServer();
    trackBackgroundTask(new Promise(() => {}), "processPublication artefactId=a-2");
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGTERM")?.();
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS + DRAIN_TIMEOUT_MS - 1);
    const exitCallsBeforeDeadline = vi.mocked(process.exit).mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);

    // Assert
    expect(exitCallsBeforeDeadline).toBe(0);
    expect(server.closeAllConnections).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith("Shutdown timed out after 90s with 1 background tasks still running", ["processPublication artefactId=a-2"]);
    expect(process.exit).toHaveBeenCalledWith(0);
  });

  it("should close the server without a delay on SIGINT", async () => {
    // Arrange
    const server = createStubServer();
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGINT")?.();
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(process.exit).toHaveBeenCalledWith(0);
  });

  it("should start the onSignal hook before the SIGTERM delay and exit only once it finishes", async () => {
    // Arrange
    const server = createStubServer();
    const hook = deferred();
    const onSignal = vi.fn(() => hook.promise);
    registerGracefulShutdown(server, { onSignal });

    // Act
    signalHandlers.get("SIGTERM")?.();
    await vi.advanceTimersByTimeAsync(0);
    const hookCallsBeforeDelay = onSignal.mock.calls.length;
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS + 30_000);
    const exitCallsWhileHookPending = vi.mocked(process.exit).mock.calls.length;
    hook.resolve();
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(hookCallsBeforeDelay).toBe(1);
    expect(exitCallsWhileHookPending).toBe(0);
    expect(process.exit).toHaveBeenCalledWith(0);
    expect(console.log).toHaveBeenCalledWith("SIGTERM signal received: closing HTTP server with 1 background tasks running");
  });

  it("should still close and exit with 0 when the onSignal hook fails", async () => {
    // Arrange
    const server = createStubServer();
    registerGracefulShutdown(server, { onSignal: () => Promise.reject(new Error("stop failed")) });

    // Act
    signalHandlers.get("SIGINT")?.();
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(process.exit).toHaveBeenCalledWith(0);
    expect(console.error).toHaveBeenCalledWith("[background-task] shutdown hook failed: stop failed");
  });

  it("should run the onSignal hook once when a second SIGTERM arrives", async () => {
    // Arrange
    const server = createStubServer();
    const onSignal = vi.fn(() => Promise.resolve());
    registerGracefulShutdown(server, { onSignal });

    // Act
    signalHandlers.get("SIGTERM")?.();
    signalHandlers.get("SIGTERM")?.();
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS);

    // Assert
    expect(onSignal).toHaveBeenCalledTimes(1);
  });

  it("should ignore a second SIGTERM while shutdown is in progress", async () => {
    // Arrange
    const server = createStubServer();
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGTERM")?.();
    signalHandlers.get("SIGTERM")?.();
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS);

    // Assert
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(process.exit).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith("SIGTERM signal received: shutdown already in progress");
  });

  it("should exit immediately on a second SIGINT without waiting for background tasks", async () => {
    // Arrange
    const server = createStubServer();
    trackBackgroundTask(new Promise(() => {}), "processPublication artefactId=a-4");
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGINT")?.();
    await vi.advanceTimersByTimeAsync(0);
    const exitCallsAfterFirstSignal = vi.mocked(process.exit).mock.calls.length;
    signalHandlers.get("SIGINT")?.();

    // Assert
    expect(exitCallsAfterFirstSignal).toBe(0);
    expect(process.exit).toHaveBeenCalledWith(0);
    expect(console.log).toHaveBeenCalledWith("SIGINT signal received again: exiting without waiting for background tasks");
  });

  it("should drain a task registered by a request still in flight during the SIGTERM delay", async () => {
    // Arrange
    const server = createStubServer();
    const lateTask = deferred();
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGTERM")?.();
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS / 2);
    trackBackgroundTask(lateTask.promise, "processPublication artefactId=a-5");
    await vi.advanceTimersByTimeAsync(CLOSE_DELAY_MS);
    const exitCallsWhileTaskPending = vi.mocked(process.exit).mock.calls.length;
    lateTask.resolve();
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(exitCallsWhileTaskPending).toBe(0);
    expect(process.exit).toHaveBeenCalledWith(0);
    expect(console.log).toHaveBeenCalledWith("HTTP server closed and all background tasks finished");
  });

  it("should log a server close error and still drain and exit with 0", async () => {
    // Arrange
    const server = createStubServer((callback) => callback(new Error("Server is not running.")));
    const task = deferred();
    trackBackgroundTask(task.promise, "thirdPartyPush artefactId=a-3");
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGINT")?.();
    await vi.advanceTimersByTimeAsync(0);
    const exitCallsWhileTaskPending = vi.mocked(process.exit).mock.calls.length;
    task.resolve();
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(console.error).toHaveBeenCalledWith("Error closing HTTP server:", "Server is not running.");
    expect(exitCallsWhileTaskPending).toBe(0);
    expect(process.exit).toHaveBeenCalledWith(0);
  });

  it("should still exit at the deadline when server close never calls back", async () => {
    // Arrange
    const server = createStubServer(() => {});
    registerGracefulShutdown(server);

    // Act
    signalHandlers.get("SIGINT")?.();
    await vi.advanceTimersByTimeAsync(DRAIN_TIMEOUT_MS - 1);
    const exitCallsBeforeDeadline = vi.mocked(process.exit).mock.calls.length;
    await vi.advanceTimersByTimeAsync(1);

    // Assert
    expect(exitCallsBeforeDeadline).toBe(0);
    expect(server.closeAllConnections).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith("Shutdown timed out after 90s with 0 background tasks still running", []);
    expect(process.exit).toHaveBeenCalledWith(0);
  });
});

function createStubServer(close: (callback: (error?: Error) => void) => void = (callback) => callback()) {
  return {
    close: vi.fn(close),
    closeAllConnections: vi.fn()
  } as unknown as http.Server;
}

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}
