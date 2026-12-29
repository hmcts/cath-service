import { once } from "node:events";
import type http from "node:http";
import type https from "node:https";
import { countBackgroundTasks, drainBackgroundTasks, trackBackgroundTask } from "./background-tasks.js";

// SIGTERM only: gives the ingress and endpoints time to stop routing here first, because the nodejs chart has no preStop hook
const CLOSE_DELAY_MS = 10_000;
// terminationGracePeriodSeconds (120) in apps/{web,api}/helm/values.yaml must cover CLOSE_DELAY_MS + DRAIN_TIMEOUT_MS
const DRAIN_TIMEOUT_MS = 90_000;

let isShuttingDown = false;

// onSignal starts as soon as the signal arrives, before the close delay, and is drained like a background task. It is
// for work that runs longer than the drain allows and must be asked to stop, such as an OG CaTH migration run.
export function registerGracefulShutdown(server: http.Server | https.Server, options: GracefulShutdownOptions = {}): void {
  process.on("SIGTERM", () => void shutDown(server, "SIGTERM", options));
  process.on("SIGINT", () => void shutDown(server, "SIGINT", options));
}

async function shutDown(server: http.Server | https.Server, signal: NodeJS.Signals, { onSignal }: GracefulShutdownOptions): Promise<void> {
  if (isShuttingDown) {
    // A repeated Ctrl+C means the developer wants out now; Kubernetes never sends a second SIGTERM, so keep the guard there
    if (signal === "SIGINT") {
      console.log("SIGINT signal received again: exiting without waiting for background tasks");
      process.exit(0);
    }
    console.log(`${signal} signal received: shutdown already in progress`);
    return;
  }
  isShuttingDown = true;

  if (onSignal) {
    trackBackgroundTask(onSignal(), "shutdown hook");
  }

  console.log(`${signal} signal received: closing HTTP server with ${countBackgroundTasks()} background tasks running`);

  if (signal === "SIGTERM") {
    await delay(CLOSE_DELAY_MS);
  }

  const deadline = new AbortController();
  const deadlineTimer = setTimeout(() => deadline.abort(), DRAIN_TIMEOUT_MS);

  // HTTP close and the task drain share one deadline, so a stuck connection cannot use up the task budget unnoticed
  await Promise.race([closeServer(server), once(deadline.signal, "abort")]);
  const pendingTasks = await drainBackgroundTasks(deadline.signal);
  clearTimeout(deadlineTimer);

  if (deadline.signal.aborted) {
    server.closeAllConnections();
    console.error(`Shutdown timed out after ${DRAIN_TIMEOUT_MS / 1000}s with ${pendingTasks.length} background tasks still running`, pendingTasks);
  } else {
    console.log("HTTP server closed and all background tasks finished");
  }

  // Always 0: a terminating pod should not show up in restart or alert metrics; a timeout is reported only in the log
  process.exit(0);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function closeServer(server: http.Server | https.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close((error) => {
      if (error) {
        console.error("Error closing HTTP server:", error.message);
      }
      resolve();
    });
  });
}

export interface GracefulShutdownOptions {
  onSignal?: () => Promise<void>;
}
