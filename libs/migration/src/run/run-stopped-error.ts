import type { StopReason } from "./run-lifecycle.js";

// Stops a run with a reason of its own, for a condition that is not PIP being unavailable
export class RunStoppedError extends Error {
  constructor(readonly stopReason: StopReason) {
    super(`Run stopped: ${stopReason}`);
    this.name = "RunStoppedError";
  }
}
