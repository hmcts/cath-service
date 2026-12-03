import { requestAccessToken, sendOutboundRequest } from "@hmcts/third-party-user";
import { readClientCredentials, toClientCredentialsScope } from "./client-credentials.js";
import { getPipApiScope } from "./pip-apis.js";
import { readMaskedPreview } from "./response-preview.js";

export async function checkPipConnection(url: URL): Promise<PipConnectionResult> {
  const credentials = readClientCredentials();
  const scope = getPipApiScope(url.hostname);
  if (!credentials || !scope) {
    return { kind: "not-configured" };
  }

  const token = await requestAccessToken({ ...credentials, scope: toClientCredentialsScope(scope) });
  if (token.kind !== "token") {
    logFailure(url, "token", token.kind === "http-status" ? `http-status-${token.status}` : token.kind);
    return { kind: "token-failure", reason: token.kind === "http-status" ? { kind: "http-status", status: token.status } : { kind: token.kind } };
  }

  const startedAt = Date.now();
  const result = await sendOutboundRequest(url.toString(), {
    method: "GET",
    headers: { Authorization: `Bearer ${token.accessToken}`, Accept: "application/json" }
  });
  const durationMs = Date.now() - startedAt;

  if (result.kind === "response") {
    const bodyPreview = await readMaskedPreview(result.response);
    return { kind: "response", status: result.status, durationMs, bodyPreview };
  }

  if (result.kind === "network-error") {
    logFailure(url, "request", "network-error", result.code);
    return { kind: "network-error", code: result.code, durationMs };
  }

  logFailure(url, "request", result.kind);
  return result.kind === "timeout" ? { kind: "timeout", durationMs } : { kind: "network-error", durationMs };
}

export function isPipConnectionCheckConfigured(): boolean {
  return readClientCredentials() !== undefined;
}

function logFailure(url: URL, stage: "token" | "request", reason: string, code?: string): void {
  const codeSuffix = code ? ` code=${code}` : "";
  console.error(`PIP connection check failed: host=${url.hostname} stage=${stage} reason=${reason}${codeSuffix}`);
}

export type TokenFailureReason =
  | { kind: "http-status"; status: number }
  | { kind: "invalid-token-response" }
  | { kind: "network-error" }
  | { kind: "timeout" }
  | { kind: "invalid-url" };

export type PipConnectionResult =
  | { kind: "not-configured" }
  | { kind: "token-failure"; reason: TokenFailureReason }
  | { kind: "response"; status: number; durationMs: number; bodyPreview?: string }
  | { kind: "network-error"; code?: string; durationMs: number }
  | { kind: "timeout"; durationMs: number };
