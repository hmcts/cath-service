import { discardBody, readTextBody, requestAccessToken, sendOutboundRequest } from "@hmcts/outbound-http";
import { readClientCredentials, toClientCredentialsScope } from "./client-credentials.js";
import { getPipApiScope } from "./pip-apis.js";
import { stripTrailingSlashes } from "./trailing-slashes.js";

const BASE_URL_VARIABLE = "PIP_DATA_MANAGEMENT_URL";
const REQUESTER_ID_VARIABLE = "PIP_REQUESTER_ID";
const LOCATIONS_CSV_PATH = "/locations/download/csv";
const DATA_MANAGEMENT_HOST_PREFIX = "pip-data-management.";
// OG has a few hundred locations, one row per reference: well under 1 MB
const MAX_CSV_BYTES = 5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchOgLocationsCsv(): Promise<OgLocationsCsvFetchResult> {
  const config = readConfig();
  if (!config) {
    return { kind: "not-configured" };
  }

  const token = await requestAccessToken({ ...config.credentials, scope: toClientCredentialsScope(config.scope) });
  if (token.kind !== "token") {
    logFailure(config.baseUrl, "token", token.kind === "http-status" ? `http-status-${token.status}` : token.kind);
    return { kind: "token-failure" };
  }

  // OG only returns the CSV when the requester is one of its system admins
  const result = await sendOutboundRequest(buildLocationsCsvUrl(config.baseUrl), {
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
  const baseUrl = parseBaseUrl(process.env[BASE_URL_VARIABLE]);
  const scope = baseUrl?.hostname.startsWith(DATA_MANAGEMENT_HOST_PREFIX) ? getPipApiScope(baseUrl.hostname) : undefined;
  const credentials = readClientCredentials();
  const requesterId = parseRequesterId(process.env[REQUESTER_ID_VARIABLE]);
  return baseUrl && scope && credentials && requesterId ? { baseUrl, scope, credentials, requesterId } : undefined;
}

function parseBaseUrl(value: string | undefined): URL | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  try {
    const url = new URL(trimmed);
    const hasCredentials = url.username !== "" || url.password !== "";
    return url.protocol === "https:" && !hasCredentials && url.search === "" ? url : undefined;
  } catch {
    return undefined;
  }
}

function parseRequesterId(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && UUID.test(trimmed) ? trimmed : undefined;
}

function buildLocationsCsvUrl(baseUrl: URL): string {
  return `${baseUrl.origin}${stripTrailingSlashes(baseUrl.pathname)}${LOCATIONS_CSV_PATH}`;
}

function logFailure(baseUrl: URL, stage: "token" | "request" | "body", reason: string, code?: string): void {
  const codeSuffix = code ? ` code=${code}` : "";
  console.error(`OG locations CSV fetch failed: host=${baseUrl.hostname} stage=${stage} reason=${reason}${codeSuffix}`);
}

interface OgLocationsConfig {
  baseUrl: URL;
  scope: string;
  credentials: NonNullable<ReturnType<typeof readClientCredentials>>;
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
