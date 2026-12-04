import { discardBody, readTextBody, sendOutboundRequest } from "@hmcts/outbound-http";
import { toClientCredentialsScope } from "./client-credentials.js";
import { buildPipApiUrl, type PipApiConfig, readPipApiConfig } from "./pip-api-config.js";
import { readRequesterId } from "./requester-id.js";
import { getCachedAccessToken } from "./token-cache.js";

const PUBLICATION_PATH = "/publication";
// A created artefact, or OG CaTH's validation message, is a few KB at most
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_DETAIL_LENGTH = 1_000;

// POST /publication, as a source system publishes. A MANUAL_UPLOAD publication is accepted only from an OG CaTH
// admin, so it is sent as PIP_REQUESTER_ID; the token must also carry OG CaTH's publisher role. The response body of a
// rejection is OG CaTH's own message, which is returned for the admin to read but never logged.
export async function uploadOgPublication(publication: OgPublicationUpload): Promise<OgPublicationUploadResult> {
  const config = readConfig();
  if (!config) return { kind: "not-configured" };

  const token = await getCachedAccessToken({ ...config.credentials, scope: toClientCredentialsScope(config.scope) });
  if (token.kind !== "token") {
    logFailure(config.baseUrl, publication.listType, token.kind === "http-status" ? `token-http-status-${token.status}` : `token-${token.kind}`);
    return { kind: "token-failure" };
  }

  const result = await sendOutboundRequest(buildPipApiUrl(config.baseUrl, PUBLICATION_PATH).href, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "x-provenance": publication.provenance,
      "x-type": publication.type,
      "x-list-type": publication.listType,
      "x-court-id": publication.courtId,
      "x-content-date": publication.contentDate,
      "x-language": publication.language,
      "x-display-from": publication.displayFrom,
      "x-display-to": publication.displayTo,
      "x-requester-id": config.requesterId
    },
    body: publication.payload
  });

  if (result.kind !== "response") {
    logFailure(config.baseUrl, publication.listType, result.kind);
    return result.kind === "timeout" ? { kind: "timeout" } : { kind: "network-error" };
  }

  if (!result.response.ok) {
    const body = await readTextBody(result.response, MAX_RESPONSE_BYTES);
    logFailure(config.baseUrl, publication.listType, `http-status-${result.status}`);
    return { kind: "rejected", status: result.status, detail: body.kind === "text" ? body.body.slice(0, MAX_DETAIL_LENGTH) : "" };
  }

  return { kind: "uploaded", artefactId: await readArtefactId(result.response) };
}

export function isOgPublicationUploadConfigured(): boolean {
  return readConfig() !== undefined;
}

function readConfig(): (PipApiConfig & { requesterId: string }) | undefined {
  const config = readPipApiConfig("DATA_MANAGEMENT");
  const requesterId = readRequesterId();
  return config && requesterId ? { ...config, requesterId } : undefined;
}

async function readArtefactId(response: Response): Promise<string | undefined> {
  const body = await readTextBody(response, MAX_RESPONSE_BYTES);
  if (body.kind !== "text") {
    await discardBody(response);
    return undefined;
  }
  try {
    const artefact: unknown = JSON.parse(body.body);
    const artefactId = typeof artefact === "object" && artefact !== null ? (artefact as Record<string, unknown>).artefactId : undefined;
    return typeof artefactId === "string" ? artefactId : undefined;
  } catch {
    return undefined;
  }
}

function logFailure(baseUrl: URL, listType: string, reason: string): void {
  console.error(`OG CaTH publication upload failed: host=${baseUrl.hostname} listType=${listType} reason=${reason}`);
}

// Dates are OG CaTH's LocalDateTime, with no offset, as its headers are read
export interface OgPublicationUpload {
  provenance: string;
  type: string;
  listType: string;
  courtId: string;
  contentDate: string;
  language: string;
  displayFrom: string;
  displayTo: string;
  payload: string;
}

export type OgPublicationUploadResult =
  | { kind: "uploaded"; artefactId?: string }
  | { kind: "rejected"; status: number; detail: string }
  | { kind: "not-configured" }
  | { kind: "token-failure" }
  | { kind: "timeout" }
  | { kind: "network-error" };
