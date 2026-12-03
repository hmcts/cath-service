import { discardBody, readTextBody, sendOutboundRequest } from "@hmcts/outbound-http";
import { toClientCredentialsScope } from "./client-credentials.js";
import { buildPipApiUrl, type PipApiConfig, readPipApiConfig } from "./pip-api-config.js";
import { getCachedAccessToken } from "./token-cache.js";

const REQUESTER_ID_VARIABLE = "PIP_REQUESTER_ID";
const LOCATIONS_CSV_PATH = "/locations/download/csv";
// OG has a few hundred locations, one row per reference: well under 1 MB
const MAX_CSV_BYTES = 5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchOgLocationsCsv(): Promise<OgLocationsCsvFetchResult> {
  const config = readConfig();
  if (!config) {
    return { kind: "not-configured" };
  }

  const token = await getCachedAccessToken({ ...config.credentials, scope: toClientCredentialsScope(config.scope) });
  if (token.kind !== "token") {
    logFailure(config.baseUrl, "token", token.kind === "http-status" ? `http-status-${token.status}` : token.kind);
    return { kind: "token-failure" };
  }

  // OG only returns the CSV when the requester is one of its system admins
  const result = await sendOutboundRequest(buildPipApiUrl(config.baseUrl, LOCATIONS_CSV_PATH).href, {
    method: "GET",
    headers: { Authorization: `Bearer ${token.accessToken}`, Accept: "text/csv, application/octet-stream", "x-requester-id": config.requesterId }
  });

  if (result.kind === "timeout") {
    logFailure(config.baseUrl, "request", "timeout");
    return { kind: "timeout" };
  }
  if (result.kind !== "response") {
    const code = result.kind === "network-error" ? result.code : undefined;
    logFailure(config.baseUrl, "request", result.kind, code);
    return { kind: "network-error", code };
  }

  if (!result.response.ok) {
    await discardBody(result.response);
    logFailure(config.baseUrl, "request", `http-status-${result.status}`);
    return { kind: "http-status", status: result.status };
  }

  const body = await readTextBody(result.response, MAX_CSV_BYTES);
  if (body.kind !== "text") {
    logFailure(config.baseUrl, "body", body.kind);
    return body.kind === "timeout" ? { kind: "timeout" } : { kind: "invalid-body" };
  }

  return { kind: "ok", body: body.body };
}

export function isOgLocationsFetchConfigured(): boolean {
  return readConfig() !== undefined;
}

function readConfig(): OgLocationsConfig | undefined {
  const config = readPipApiConfig("DATA_MANAGEMENT");
  const requesterId = parseRequesterId(process.env[REQUESTER_ID_VARIABLE]);
  return config && requesterId ? { ...config, requesterId } : undefined;
}

function parseRequesterId(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && UUID.test(trimmed) ? trimmed : undefined;
}

function logFailure(baseUrl: URL, stage: "token" | "request" | "body", reason: string, code?: string): void {
  const codeSuffix = code ? ` code=${code}` : "";
  console.error(`OG locations CSV fetch failed: host=${baseUrl.hostname} stage=${stage} reason=${reason}${codeSuffix}`);
}

interface OgLocationsConfig extends PipApiConfig {
  requesterId: string;
}

export type OgLocationsCsvFetchResult =
  | { kind: "ok"; body: string }
  | { kind: "not-configured" }
  | { kind: "token-failure" }
  | { kind: "http-status"; status: number }
  | { kind: "timeout" }
  | { kind: "network-error"; code?: string }
  | { kind: "invalid-body" };
