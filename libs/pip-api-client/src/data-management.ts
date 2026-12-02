import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { readClientCredentials, toClientCredentialsScope } from "./client-credentials.js";
import { getCachedAccessToken } from "./token-cache.js";

const PUBLICATIONS_PATH = "/migration-support/publication";
const PUBLICATION_FILES_PATH = "/migration-support/publication/files";
const FETCH_LIMITS = {
  // A background run: the metadata is every OG CaTH artefact in one unpaged array, and a day's files are one zip
  background: { timeoutMs: 120_000, filesTimeoutMs: 30 * 60_000, maxAttempts: 3 },
  // Inside a web request: one short attempt, so the page can show "could not be reached" before the gateway times out
  interactive: { timeoutMs: 20_000, filesTimeoutMs: 20_000, maxAttempts: 1 }
} as const;
const BACKOFF_BASE_MS = 1_000;
const MAX_RETRY_AFTER_MS = 30_000;
// The bearer token is only sent to OG CaTH's data management API, over HTTPS; plain HTTP only to a local stub
const DATA_MANAGEMENT_HOST = /^pip-data-management(\.[a-z0-9-]+)?\.platform\.hmcts\.net$/;
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export function isMigrationPublicationsSourceConfigured(): boolean {
  return readBaseUrl() !== undefined && readScope() !== undefined && readClientCredentials() !== undefined;
}

export async function getMigrationPublications(
  filter: MigrationPublicationsFilter,
  mode: MigrationPublicationsFetchMode = "background",
  signal?: AbortSignal
): Promise<MigrationPublicationsResult> {
  const result = await requestWithRetry(PUBLICATIONS_PATH, filter, mode, "application/json", FETCH_LIMITS[mode].timeoutMs, readPublications, signal);
  return result.kind === "ok" ? { kind: "publications", publications: result.value } : result;
}

// Streams the zip to destPath rather than holding it in memory: a busy day's files can be gigabytes. The download is
// aborted once it passes maxBytes, or when the signal fires (the pod is stopping). The file is removed when the
// download does not complete.
export async function downloadMigrationPublicationFiles(
  filter: MigrationPublicationsFilter,
  destPath: string,
  { mode = "background", maxBytes, signal }: DownloadOptions = {}
): Promise<MigrationPublicationFilesResult> {
  const result = await requestWithRetry(
    PUBLICATION_FILES_PATH,
    filter,
    mode,
    "application/zip",
    FETCH_LIMITS[mode].filesTimeoutMs,
    (response, url) => writeBody(response, url, destPath, maxBytes),
    signal
  );
  if (result.kind !== "ok") {
    await rm(destPath, { force: true }).catch(() => undefined);
    return result;
  }
  return { kind: "downloaded", bytes: result.value };
}

async function requestWithRetry<T, E extends DownloadFailure = never>(
  path: string,
  filter: MigrationPublicationsFilter,
  mode: MigrationPublicationsFetchMode,
  accept: string,
  timeoutMs: number,
  readBody: (response: Response, url: URL) => Promise<BodyOutcome<T, E>>,
  signal?: AbortSignal
): Promise<{ kind: "ok"; value: T } | FailureResult | E | Aborted> {
  const baseUrl = readBaseUrl();
  const scope = readScope();
  const credentials = readClientCredentials();
  if (!baseUrl || !scope || !credentials) {
    return { kind: "not-configured" };
  }

  const url = buildUrl(baseUrl, path, filter);
  const limits = FETCH_LIMITS[mode];
  for (let attempt = 1; ; attempt++) {
    const token = await getCachedAccessToken({ ...credentials, scope: toClientCredentialsScope(scope) });
    if (token.kind !== "token") {
      log(url, `token-${token.kind === "http-status" ? `http-status-${token.status}` : token.kind}`);
      return { kind: "unavailable", reason: "token-failure" };
    }

    if (signal?.aborted) return { kind: "aborted" };
    const outcome = await request(url, token.accessToken, accept, timeoutMs, readBody, signal);
    if (signal?.aborted) return { kind: "aborted" };
    if (outcome.kind !== "retry") {
      return outcome;
    }
    if (attempt >= limits.maxAttempts) {
      return { kind: "unavailable", reason: outcome.reason };
    }
    await wait(outcome.retryAfterMs ?? BACKOFF_BASE_MS * 2 ** (attempt - 1));
  }
}

function readBaseUrl(): URL | undefined {
  const value = process.env.PIP_DATA_MANAGEMENT_URL?.trim();
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  const isLoopback = LOOPBACK_HOSTS.includes(host);
  const isAllowed = isLoopback ? url.protocol === "https:" || url.protocol === "http:" : url.protocol === "https:" && DATA_MANAGEMENT_HOST.test(host);
  if (!isAllowed) {
    console.error(`PIP_DATA_MANAGEMENT_URL is not an HTTPS pip-data-management host; migration of publications is not configured: host=${host}`);
    return undefined;
  }
  return url;
}

function readScope(): string | undefined {
  const scope = process.env.PIP_DATA_MANAGEMENT_SCOPE?.trim();
  return scope ? scope : undefined;
}

function buildUrl(baseUrl: URL, path: string, filter: MigrationPublicationsFilter): URL {
  const url = new URL(`${baseUrl.pathname.replace(/\/+$/, "")}${path}`, baseUrl);
  if (filter.lastReceivedDateFrom) url.searchParams.set("lastReceivedDateFrom", filter.lastReceivedDateFrom);
  if (filter.lastReceivedDateTo) url.searchParams.set("lastReceivedDateTo", filter.lastReceivedDateTo);
  return url;
}

async function request<T, E extends DownloadFailure>(
  url: URL,
  accessToken: string,
  accept: string,
  timeoutMs: number,
  readBody: (response: Response, url: URL) => Promise<BodyOutcome<T, E>>,
  signal?: AbortSignal
): Promise<{ kind: "ok"; value: T } | FailureResult | RetryOutcome | E> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}`, Accept: accept },
      redirect: "manual",
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout
    });
  } catch (error) {
    const reason = isTimeout(error) ? "timeout" : "network-error";
    log(url, reason);
    return { kind: "retry", reason };
  }

  if (response.status === 429 || response.status >= 500) {
    await discard(response);
    log(url, `http-status-${response.status}`);
    return { kind: "retry", reason: "server-error", retryAfterMs: readRetryAfter(response) };
  }

  if (response.status === 401 || response.status === 403) {
    await discard(response);
    log(url, `http-status-${response.status}`);
    return { kind: "unauthorised", status: response.status };
  }

  if (!response.ok) {
    await discard(response);
    log(url, `http-status-${response.status}`);
    return { kind: "unexpected-response", status: response.status };
  }

  return readBody(response, url);
}

async function readPublications(response: Response, url: URL): Promise<BodyOutcome<MigrationPublication[]>> {
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    const reason = isTimeout(error) ? "timeout" : "invalid-body";
    log(url, reason);
    return reason === "timeout" ? { kind: "retry", reason } : { kind: "unexpected-response", status: response.status };
  }

  if (!Array.isArray(body) || !body.every(isMigrationPublication)) {
    log(url, "invalid-body");
    return { kind: "unexpected-response", status: response.status };
  }

  console.info(`PIP migration publications fetched: host=${url.hostname} status=${response.status} artefacts=${body.length}`);
  return { kind: "ok", value: body };
}

async function writeBody(response: Response, url: URL, destPath: string, maxBytes?: number): Promise<BodyOutcome<number, DownloadFailure>> {
  if (!response.body) {
    log(url, "invalid-body");
    return { kind: "unexpected-response", status: response.status };
  }

  const declared = Number(response.headers.get("content-length"));
  if (maxBytes !== undefined && Number.isFinite(declared) && declared > maxBytes) {
    await discard(response);
    log(url, "too-large");
    return { kind: "too-large", limitBytes: maxBytes };
  }

  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;
      if (maxBytes !== undefined && bytes > maxBytes) callback(new DownloadTooLargeError());
      else callback(null, chunk);
    }
  });
  try {
    await pipeline(Readable.fromWeb(response.body as WebReadableStream<Uint8Array>), counter, createWriteStream(destPath));
  } catch (error) {
    if (error instanceof DownloadTooLargeError && maxBytes !== undefined) {
      log(url, "too-large");
      return { kind: "too-large", limitBytes: maxBytes };
    }
    if (isNoSpace(error)) {
      log(url, "no-space");
      return { kind: "no-space" };
    }
    const reason = isTimeout(error) ? "timeout" : "network-error";
    log(url, reason);
    return { kind: "retry", reason };
  }

  console.info(`PIP migration publication files fetched: host=${url.hostname} status=${response.status} bytes=${bytes}`);
  return { kind: "ok", value: bytes };
}

class DownloadTooLargeError extends Error {
  constructor() {
    super("Download passed its size limit");
    this.name = "DownloadTooLargeError";
  }
}

function isMigrationPublication(value: unknown): value is MigrationPublication {
  if (typeof value !== "object" || value === null) return false;
  const publication = value as Record<string, unknown>;
  return (
    typeof publication.artefactId === "string" &&
    (publication.searchData === undefined || publication.searchData === null || Array.isArray(publication.searchData))
  );
}

function readRetryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : undefined;
}

async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

function isNoSpace(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOSPC";
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Never logs the query or anything from the response body
function log(url: URL, reason: string): void {
  console.error(`PIP migration publications request failed: host=${url.hostname} path=${url.pathname} reason=${reason}`);
}

export type MigrationPublicationsFetchMode = keyof typeof FETCH_LIMITS;

// Inclusive ISO dates (yyyy-MM-dd) on the artefact's last received date
export interface MigrationPublicationsFilter {
  lastReceivedDateFrom?: string;
  lastReceivedDateTo?: string;
}

// One item of GET /migration-support/publication on pip-data-management
export interface MigrationPublication {
  artefactId: string;
  provenance?: string;
  sourceArtefactId?: string | null;
  type?: string;
  sensitivity?: string;
  language?: string;
  displayFrom?: string | null;
  displayTo?: string | null;
  listType?: string;
  locationId?: string;
  contentDate?: string;
  isFlatFile?: boolean;
  payload?: string | null;
  lastReceivedDate?: string;
  supersededCount?: number | null;
  payloadSize?: number | null;
  searchData?: MigrationPublicationSearch[] | null;
}

export interface MigrationPublicationSearch {
  caseNumber?: string | null;
  caseName?: string | null;
}

type FailureResult =
  | { kind: "not-configured" }
  | { kind: "unauthorised"; status: number }
  | { kind: "unexpected-response"; status: number }
  | { kind: "unavailable"; reason: "token-failure" | "timeout" | "network-error" | "server-error" };

export type MigrationPublicationsResult = { kind: "publications"; publications: MigrationPublication[] } | Aborted | FailureResult;

export type MigrationPublicationFilesResult = { kind: "downloaded"; bytes: number } | DownloadFailure | Aborted | FailureResult;

export interface DownloadOptions {
  mode?: MigrationPublicationsFetchMode;
  // The download is aborted, and the partial file removed, once more than this many bytes have arrived
  maxBytes?: number;
  signal?: AbortSignal;
}

type RetryOutcome = { kind: "retry"; reason: "timeout" | "network-error" | "server-error"; retryAfterMs?: number };

type DownloadFailure = { kind: "no-space" } | { kind: "too-large"; limitBytes: number };

type Aborted = { kind: "aborted" };

type BodyOutcome<T, E extends DownloadFailure = never> = { kind: "ok"; value: T } | { kind: "unexpected-response"; status: number } | RetryOutcome | E;
