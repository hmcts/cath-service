import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type BackgroundTasksModule = typeof import("./background-tasks.js");

let backgroundTasks: BackgroundTasksModule;

beforeEach(async () => {
  vi.resetModules();
  backgroundTasks = await import("./background-tasks.js");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("trackBackgroundTask", () => {
  it("should keep a task pending until it resolves and then remove it", async () => {
    // Arrange
    const task = deferred();

    // Act
    backgroundTasks.trackBackgroundTask(task.promise, "processPublication artefactId=a-1");
    const countWhilePending = backgroundTasks.countBackgroundTasks();
    task.resolve();
    await flushMicrotasks();

    // Assert
    expect(countWhilePending).toBe(1);
    expect(backgroundTasks.countBackgroundTasks()).toBe(0);
  });

  it("should remove and log a task that rejects without causing an unhandled rejection", async () => {
    // Arrange
    const unhandledRejection = vi.fn();
    process.on("unhandledRejection", unhandledRejection);
    const task = deferred();

    // Act
    backgroundTasks.trackBackgroundTask(task.promise, "thirdPartyPush artefactId=a-2");
    task.reject(new Error("Courtel unavailable"));
    await flushMicrotasks();
    await new Promise((resolve) => setImmediate(resolve));
    process.off("unhandledRejection", unhandledRejection);

    // Assert
    expect(backgroundTasks.countBackgroundTasks()).toBe(0);
    expect(console.error).toHaveBeenCalledWith("[background-task] thirdPartyPush artefactId=a-2 failed: Courtel unavailable");
    expect(unhandledRejection).not.toHaveBeenCalled();
  });

  it("should log a non-Error rejection reason as a string", async () => {
    // Arrange
    const task = deferred();

    // Act
    backgroundTasks.trackBackgroundTask(task.promise, "deleteArtefactBlobs artefactId=a-3");
    task.reject("blob missing");
    await flushMicrotasks();

    // Assert
    expect(console.error).toHaveBeenCalledWith("[background-task] deleteArtefactBlobs artefactId=a-3 failed: blob missing");
  });
});

describe("drainBackgroundTasks", () => {
  it("should resolve with no pending descriptions when nothing is tracked", async () => {
    // Act
    const pending = await backgroundTasks.drainBackgroundTasks(new AbortController().signal);

    // Assert
    expect(pending).toEqual([]);
  });

  it("should wait for a task that registers another task while running", async () => {
    // Arrange
    const child = deferred();
    const parent = deferred();
    const parentWork = parent.promise.then(() => {
      backgroundTasks.trackBackgroundTask(child.promise, "thirdPartyPush artefactId=a-4");
    });
    backgroundTasks.trackBackgroundTask(parentWork, "processPublication artefactId=a-4");
    let isDrained = false;

    // Act
    const drain = backgroundTasks.drainBackgroundTasks(new AbortController().signal).then((pending) => {
      isDrained = true;
      return pending;
    });
    parent.resolve();
    await flushMicrotasks();
    const isDrainedBeforeChildSettles = isDrained;
    child.resolve();
    const pending = await drain;

    // Assert
    expect(isDrainedBeforeChildSettles).toBe(false);
    expect(pending).toEqual([]);
    expect(backgroundTasks.countBackgroundTasks()).toBe(0);
  });

  it("should return the descriptions still pending when the signal aborts", async () => {
    // Arrange
    const finished = deferred();
    backgroundTasks.trackBackgroundTask(new Promise(() => {}), "processPublication artefactId=a-5");
    backgroundTasks.trackBackgroundTask(finished.promise, "processPublication artefactId=a-6");
    const controller = new AbortController();

    // Act
    const drain = backgroundTasks.drainBackgroundTasks(controller.signal);
    finished.resolve();
    await flushMicrotasks();
    controller.abort();
    const pending = await drain;

    // Assert
    expect(pending).toEqual(["processPublication artefactId=a-5"]);
  });

  it("should return the pending descriptions immediately when the signal has already aborted", async () => {
    // Arrange
    backgroundTasks.trackBackgroundTask(new Promise(() => {}), "thirdPartyOAuthDeletion artefactId=a-7");

    // Act
    const pending = await backgroundTasks.drainBackgroundTasks(AbortSignal.abort());

    // Assert
    expect(pending).toEqual(["thirdPartyOAuthDeletion artefactId=a-7"]);
  });
});

function deferred() {
  let resolve: () => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}
