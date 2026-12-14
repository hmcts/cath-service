// PIP is the source for the forward migration and the target for the reverse one, so the error is named after PIP
export class PipUnavailableError extends Error {
  constructor(readonly reason: PipUnavailableReason) {
    super(`PIP unavailable: ${reason}`);
    this.name = "PipUnavailableError";
  }
}

export type PipUnavailableReason = "unreachable" | "not-authorised" | "unexpected-response" | "not-configured";
