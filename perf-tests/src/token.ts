import { asLongAsDuring, doIf, exec, GlobalStore, getEnvironmentVariable, jmesPath, pause, type ScenarioBuilder, scenario } from "@gatling.io/core";
import { http } from "@gatling.io/http";
import { entraTokenUrl, publisherScope } from "./entra-token.js";

const TOKEN_KEY = "publisherToken";
const REFRESH_AT_KEY = "publisherTokenRefreshAt";
// Refreshed this long before Entra expires it, so no request is sent with a token about to lapse
const REFRESH_MARGIN_SECONDS = 300;
const TOKEN_CHECK_INTERVAL_SECONDS = 5;
const MAX_TOKEN_WAIT_SECONDS = 60;

// One virtual user fetches the publisher token and keeps it fresh for the whole run; publication users only read it,
// so Entra sees one token request an hour instead of one per publication.
export function tokenScenario(runSeconds: number): ScenarioBuilder {
  const tenantId = requiredEnvironmentVariable("AZURE_TENANT_ID");
  const clientId = requiredEnvironmentVariable("CATH_SERVICE_API_CLIENT_ID");
  const clientSecret = requiredEnvironmentVariable("CATH_SERVICE_API_CLIENT_SECRET");

  const fetchToken = http("Entra token")
    .post(entraTokenUrl(tenantId))
    .formParam("client_id", clientId)
    .formParam("client_secret", clientSecret)
    .formParam("scope", publisherScope(clientId))
    .formParam("grant_type", "client_credentials")
    .check(jmesPath("access_token").saveAs("accessToken"), jmesPath("expires_in").ofInt().saveAs("expiresIn"));

  return scenario("Publisher token")
    .during(runSeconds)
    .on(
      doIf(isRefreshDue).then(
        exec(fetchToken).exec((session) => {
          if (session.contains("accessToken")) {
            GlobalStore.put(TOKEN_KEY, session.get<string>("accessToken"));
            GlobalStore.put(REFRESH_AT_KEY, Date.now() + (session.get<number>("expiresIn") - REFRESH_MARGIN_SECONDS) * 1000);
          }
          return session;
        })
      ),
      pause(TOKEN_CHECK_INTERVAL_SECONDS)
    );
}

// Publication users start alongside the token user, so they wait for its first token rather than send 401s
export const waitForToken = asLongAsDuring(() => !GlobalStore.containsKey(TOKEN_KEY), MAX_TOKEN_WAIT_SECONDS).on(pause(1));

export function bearerToken(): string {
  return `Bearer ${GlobalStore.getOrDefault(TOKEN_KEY, "")}`;
}

function isRefreshDue(): boolean {
  return Date.now() >= GlobalStore.getOrDefault(REFRESH_AT_KEY, 0);
}

function requiredEnvironmentVariable(name: string): string {
  const value = getEnvironmentVariable(name, "");
  if (!value) {
    throw new Error(`${name} is not set: see perf-tests/README.md for loading the publisher credentials`);
  }
  return value;
}
