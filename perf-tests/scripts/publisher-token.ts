import { requestAccessToken } from "@hmcts/outbound-http";
import { entraTokenUrl, publisherScope } from "../src/entra-token.js";

// The Node counterpart of src/token.ts, which only runs inside Gatling. Setup publishes a few artefacts in one go, well
// inside a token's lifetime, so one token is fetched and no refresh is needed.
export async function fetchPublisherToken(environment: NodeJS.ProcessEnv = process.env): Promise<string> {
  const tenantId = requiredVariable(environment, "AZURE_TENANT_ID");
  const clientId = requiredVariable(environment, "CATH_SERVICE_API_CLIENT_ID");
  const clientSecret = requiredVariable(environment, "CATH_SERVICE_API_CLIENT_SECRET");

  const result = await requestAccessToken({ tokenUrl: entraTokenUrl(tenantId), clientId, clientSecret, scope: publisherScope(clientId) });
  if (result.kind !== "token") {
    throw new Error(`Entra token request failed: ${JSON.stringify(result)}`);
  }
  return result.accessToken;
}

function requiredVariable(environment: NodeJS.ProcessEnv, name: string): string {
  const value = environment[name];
  if (!value) {
    throw new Error(`${name} is not set: see perf-tests/README.md for loading the publisher credentials`);
  }
  return value;
}
