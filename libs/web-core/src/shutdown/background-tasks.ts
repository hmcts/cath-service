import { once } from "node:events";

// Shared process state: registered by request handlers, drained by graceful-shutdown.ts on SIGTERM
const pendingTasks = new Map<Promise<unknown>, string>();

export function trackBackgroundTask(task: Promise<unknown>, description: string): void {
  pendingTasks.set(task, description);
  task.then(
    () => {
      pendingTasks.delete(task);
    },
    (error: unknown) => {
      pendingTasks.delete(task);
      console.error(`[background-task] ${description} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  );
}

export function countBackgroundTasks(): number {
  return pendingTasks.size;
}

export async function drainBackgroundTasks(signal: AbortSignal): Promise<string[]> {
  const aborted = once(signal, "abort");

  // Re-checked after each pass because a running task can register further tasks
  while (pendingTasks.size > 0 && !signal.aborted) {
    await Promise.race([Promise.allSettled([...pendingTasks.keys()]), aborted]);
  }

  return [...pendingTasks.values()];
}
