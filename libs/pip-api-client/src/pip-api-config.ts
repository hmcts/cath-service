import { readClientCredentials } from "./client-credentials.js";
import { stripTrailingSlashes } from "./trailing-slashes.js";

const PIP_API = {
  ACCOUNT_MANAGEMENT: { hostPrefix: "pip-account-management", urlVariable: "PIP_ACCOUNT_MANAGEMENT_URL", scopeVariable: "PIP_ACCOUNT_MANAGEMENT_SCOPE" },
  DATA_MANAGEMENT: { hostPrefix: "pip-data-management", urlVariable: "PIP_DATA_MANAGEMENT_URL", scopeVariable: "PIP_DATA_MANAGEMENT_SCOPE" }
} as const;
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const HOST_SUFFIX = ".platform.hmcts.net";
// PROD hosts have no environment segment, e.g. pip-data-management.platform.hmcts.net
const ENVIRONMENT_SEGMENT = /^(\.[a-z0-9-]+)?$/;

// The base URL, scope and client credentials an OG CaTH migration client needs, or undefined when any is missing.
// The URL comes from config, not an admin, so unlike the connection check it may be a local stub over plain HTTP.
export function readPipApiConfig(name: PipApiName): PipApiConfig | undefined {
  const api = PIP_API[name];
  const baseUrl = readBaseUrl(api);
  const scope = process.env[api.scopeVariable]?.trim();
  const credentials = readClientCredentials();
  return baseUrl && scope && credentials ? { baseUrl, scope, credentials } : undefined;
}

export function buildPipApiUrl(baseUrl: URL, path: string): URL {
  return new URL(`${stripTrailingSlashes(baseUrl.pathname)}${path}`, baseUrl);
}

// The bearer token is only sent to the named PIP API over HTTPS, or to a local stub
function readBaseUrl(api: PipApi): URL | undefined {
  const value = process.env[api.urlVariable]?.trim();
  if (!value) return undefined;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    console.error(`${api.urlVariable} is not a URL; ${api.hostPrefix} is not configured`);
    return undefined;
  }

  const host = url.hostname.toLowerCase();
  const hasCredentials = url.username !== "" || url.password !== "";
  const isAllowedHost = LOOPBACK_HOSTS.includes(host)
    ? url.protocol === "https:" || url.protocol === "http:"
    : url.protocol === "https:" && isPipApiHost(host, api.hostPrefix);
  if (hasCredentials || url.search !== "" || !isAllowedHost) {
    console.error(`${api.urlVariable} is not an HTTPS ${api.hostPrefix} host; ${api.hostPrefix} is not configured: host=${host}`);
    return undefined;
  }
  return url;
}

function isPipApiHost(host: string, prefix: string): boolean {
  return host.startsWith(prefix) && host.endsWith(HOST_SUFFIX) && ENVIRONMENT_SEGMENT.test(host.slice(prefix.length, host.length - HOST_SUFFIX.length));
}

type PipApi = (typeof PIP_API)[keyof typeof PIP_API];

export type PipApiName = keyof typeof PIP_API;

export interface PipApiConfig {
  baseUrl: URL;
  scope: string;
  credentials: NonNullable<ReturnType<typeof readClientCredentials>>;
}
