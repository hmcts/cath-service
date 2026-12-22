import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "index.njk";
const USER_ID = "00000000-0000-0000-0000-000000000001";
const CLIENT_SECRET = randomBytes(16).toString("hex");

function buildData(overrides: Record<string, unknown> = {}) {
  return {
    destinationUrl: "https://dest.example.com",
    tokenUrl: "https://token.example.com",
    scope: "openid",
    clientId: "my-client-id",
    ...overrides
  };
}

function renderPage(overrides: Record<string, unknown> = {}) {
  return render(env, TEMPLATE, { ...en, userId: USER_ID, buttonText: en.createButton, hasClientSecret: false, data: buildData(), ...overrides });
}

let env: nunjucks.Environment;

beforeEach(() => {
  const webCoreViews = path.resolve(__dirname, "../../../../../../web-core/src/views");
  env = createTestEnvironment([__dirname, webCoreViews]);
});

describe("third-party-subscribers oauth-config template", () => {
  it("should render the heading and the non-secret values", () => {
    const { $ } = renderPage();

    expect($("h1").text().trim()).toBe(en.pageTitle);
    expect($("#destinationUrl").attr("value")).toBe("https://dest.example.com");
    expect($("#tokenUrl").attr("value")).toBe("https://token.example.com");
    expect($("#scope").attr("value")).toBe("openid");
    expect($("#clientId").attr("value")).toBe("my-client-id");
    assertNoErrors($);
  });

  it("should render the client secret input without a value even when one is passed in data", () => {
    const { html, $ } = renderPage({ hasClientSecret: true, data: buildData({ clientSecret: CLIENT_SECRET }), clientSecret: CLIENT_SECRET });

    const input = $("input#clientSecret");
    expect(input).toHaveLength(1);
    expect(input.attr("type")).toBe("password");
    expect(input.attr("value")).toBeUndefined();
    expect(input.attr("autocomplete")).toBe("new-password");
    expect(html).not.toContain(CLIENT_SECRET);
  });

  it("should show the secret-already-set hint when a secret is held", () => {
    const { $ } = renderPage({ hasClientSecret: true });

    expect($("#clientSecret-hint").text().trim()).toBe(en.clientSecretHint);
    expect($("input#clientSecret").attr("aria-describedby")).toContain("clientSecret-hint");
  });

  it("should not show a hint when no secret is held", () => {
    const { $ } = renderPage({ hasClientSecret: false });

    expect($("#clientSecret-hint")).toHaveLength(0);
  });

  it("should show the re-enter hint on an error re-render when a secret is held", () => {
    const { $ } = renderPage({ hasClientSecret: true, errors: [{ text: en.scopeRequired, href: "#scope" }], data: buildData({ scope: "" }) });

    expect($("#clientSecret-hint").text().trim()).toBe(en.clientSecretReenterHint);
    assertErrorSummary($, [en.scopeRequired]);
  });

  it("should not show a hint on an error re-render when no secret is held", () => {
    const { $ } = renderPage({ hasClientSecret: false, errors: [{ text: en.clientSecretRequired, href: "#clientSecret" }] });

    expect($("#clientSecret-hint")).toHaveLength(0);
  });

  it("should show the error summary and inline error for a missing client secret", () => {
    const { html, $ } = renderPage({
      errors: [{ text: en.clientSecretRequired, href: "#clientSecret" }],
      data: buildData({ clientSecret: CLIENT_SECRET })
    });

    assertErrorSummary($, [en.clientSecretRequired]);
    expect($("#clientSecret-error").text()).toContain(en.clientSecretRequired);
    expect($("input#clientSecret").attr("value")).toBeUndefined();
    expect(html).not.toContain(CLIENT_SECRET);
  });

  it("should not render an isExisting hidden field", () => {
    const { $ } = renderPage();

    expect($("input[name='isExisting']")).toHaveLength(0);
  });

  it("should render the server-derived button text", () => {
    const { $ } = renderPage({ buttonText: en.updateButton });

    expect($("form button[type=submit]").text().trim()).toBe(en.updateButton);
  });
});
