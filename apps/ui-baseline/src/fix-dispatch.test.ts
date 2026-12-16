import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { dispatchFix } from "./fix-dispatch.js";

const RUN_ID = "2026-12-16T10-12-03-123Z-a1b2c3";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const APP = { id: "12345", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };

// GitHub's three answers: the repository's installation, a token for it, and the dispatch
function fakeGitHub(dispatchStatus = 204) {
  const calls: { url: string; method: string; authorization: string; body: unknown }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    calls.push({ url, method: init.method ?? "GET", authorization: headers.Authorization, body: init.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith("/installation")) return Response.json({ id: 99 });
    if (url.endsWith("/access_tokens")) return Response.json({ token: "installation-token" }, { status: 201 });
    return new Response(null, { status: dispatchStatus });
  }) as typeof fetch;
  return { calls, request };
}

describe("dispatchFix", () => {
  it("should start the fix workflow on master for the list type's ticked findings, with a token that can only start workflows", async () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    await dispatchFix(APP, RUN_ID, "SJP_PUBLIC_LIST", ["f-1a2b3c4d5e", "f-0f9e8d7c6b"], github.request);

    // Assert
    expect(github.calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      "GET https://api.github.com/repos/hmcts/cath-service/installation",
      "POST https://api.github.com/app/installations/99/access_tokens",
      "POST https://api.github.com/repos/hmcts/cath-service/actions/workflows/ui-baseline-fix.yml/dispatches"
    ]);
    expect(github.calls[1].body).toEqual({ repositories: ["cath-service"], permissions: { actions: "write" } });
    expect(github.calls[2].authorization).toBe("Bearer installation-token");
    expect(github.calls[2].body).toEqual({
      ref: "master",
      inputs: { "run-id": RUN_ID, targets: "SJP_PUBLIC_LIST", findings: "f-1a2b3c4d5e,f-0f9e8d7c6b", "base-branch": "master" }
    });
  });

  it("should sign in as the app with a short-lived token signed by its key", async () => {
    // Arrange
    const github = fakeGitHub();
    const now = Math.floor(Date.now() / 1000);

    // Act
    await dispatchFix(APP, RUN_ID, "SJP_PUBLIC_LIST", [], github.request);

    // Assert
    const [header, payload, signature] = github.calls[0].authorization.replace("Bearer ", "").split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    expect(createVerify("RSA-SHA256").update(`${header}.${payload}`).verify(publicKey, signature, "base64url")).toBe(true);
    expect(claims.iss).toBe("12345");
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(600);
    expect(claims.iat).toBeLessThanOrEqual(now);
  });

  it("should fail when GitHub refuses the dispatch", async () => {
    // Arrange
    const github = fakeGitHub(422);

    // Act
    const dispatched = dispatchFix(APP, RUN_ID, "SJP_PUBLIC_LIST", [], github.request);

    // Assert
    await expect(dispatched).rejects.toThrow("GitHub answered 422 to /repos/hmcts/cath-service/actions/workflows/ui-baseline-fix.yml/dispatches");
  });
});
