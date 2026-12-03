import type { TokenRequestConfig } from "@hmcts/outbound-http";
import { stripTrailingSlashes } from "./trailing-slashes.js";

const DEFAULT_SCOPE_SUFFIX = "/.default";

export function readClientCredentials(): Omit<TokenRequestConfig, "scope"> | undefined {
  const tenantId = process.env.AZURE_TENANT_ID?.trim();
  const clientId = process.env.PIP_API_CLIENT_ID?.trim();
  const clientSecret = process.env.PIP_API_CLIENT_SECRET?.trim();

  if (!tenantId || !clientId || !clientSecret) {
    return undefined;
  }

  return {
    tokenUrl: `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
    clientId,
    clientSecret
  };
}

// The client-credentials grant only accepts "<app ID URI>/.default"; Key Vault holds the bare app ID URI
export function toClientCredentialsScope(scope: string): string {
  const appIdUri = stripTrailingSlashes(scope);
  return appIdUri.endsWith(DEFAULT_SCOPE_SUFFIX) ? appIdUri : `${appIdUri}${DEFAULT_SCOPE_SUFFIX}`;
}
