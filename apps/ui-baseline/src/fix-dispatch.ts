import { createSign } from "node:crypto";

export const FIX_REPO = "hmcts/cath-service";
export const FIX_WORKFLOW = "ui-baseline-fix.yml";
export const FIX_WORKFLOW_URL = `https://github.com/${FIX_REPO}/actions/workflows/${FIX_WORKFLOW}`;

const API = "https://api.github.com";
// GitHub refuses an app token issued in the future or valid for more than ten minutes; the clock
// skew allowance is the one its documentation gives
const TOKEN_BACKDATE_SECONDS = 60;
const TOKEN_LIFETIME_SECONDS = 540;

// Starts the fix workflow for one target of a finished check, for the findings given (all of them when
// none are), as the GitHub App the vault holds. The installation token it asks for can only start
// workflows in this repository, whatever else the app may do.
export async function dispatchFix(app: GitHubApp, runId: string, target: string, findings: string[], request: typeof fetch = fetch): Promise<void> {
  const appToken = signedAppToken(app, Math.floor(Date.now() / 1000));
  const installation = await call<{ id: number }>(request, `${API}/repos/${FIX_REPO}/installation`, appToken);
  const { token } = await call<{ token: string }>(request, `${API}/app/installations/${installation.id}/access_tokens`, appToken, {
    repositories: [FIX_REPO.split("/")[1]],
    permissions: { actions: "write" }
  });
  await call(request, `${API}/repos/${FIX_REPO}/actions/workflows/${FIX_WORKFLOW}/dispatches`, token, {
    ref: "master",
    inputs: { "run-id": runId, targets: target, findings: findings.join(","), "base-branch": "master" }
  });
}

// The hosted check has no GitHub App in the vault to start the fix workflow with
export class FixNotSetUp extends Error {
  constructor(missing: string[]) {
    super(`no ${missing.join(" or ")} in the vault`);
  }
}

function signedAppToken(app: GitHubApp, now: number): string {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iat: now - TOKEN_BACKDATE_SECONDS, exp: now + TOKEN_LIFETIME_SECONDS, iss: app.id })}`;
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(app.privateKey, "base64url")}`;
}

async function call<T>(request: typeof fetch, url: string, token: string, body?: object): Promise<T> {
  const response = await request(url, {
    method: body ? "POST" : "GET",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${new URL(url).pathname}`);
  return (response.status === 204 ? null : await response.json()) as T;
}

export interface GitHubApp {
  id: string;
  privateKey: string;
}
