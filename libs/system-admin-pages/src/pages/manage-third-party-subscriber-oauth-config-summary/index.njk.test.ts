import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "index.njk";
const USER_ID = "00000000-0000-0000-0000-000000000001";
const CLIENT_SECRET = randomBytes(16).toString("hex");

const config = {
  destinationUrl: "https://dest.example.com",
  tokenUrl: "https://token.example.com",
  scope: "openid",
  clientId: "my-client-id"
};

function renderPage(overrides: Record<string, unknown> = {}) {
  return render(env, TEMPLATE, { ...en, userId: USER_ID, config, ...overrides });
}

let env: nunjucks.Environment;

beforeEach(() => {
  const webCoreViews = path.resolve(__dirname, "../../../../web-core/src/views");
  env = createTestEnvironment([__dirname, webCoreViews]);
});

describe("third-party-subscribers oauth-config summary template", () => {
  it("should render one row for each non-secret value", () => {
    const { $ } = renderPage();

    const keys = $(".govuk-summary-list__key")
      .map((_, el) => $(el).text().trim())
      .get();
    const values = $(".govuk-summary-list__value")
      .map((_, el) => $(el).text().trim())
      .get();
    expect($(".govuk-summary-list__row")).toHaveLength(4);
    expect(keys).toEqual([en.destinationUrlLabel, en.tokenUrlLabel, en.scopeLabel, en.clientIdLabel]);
    expect(values).toEqual(["https://dest.example.com", "https://token.example.com", "openid", "my-client-id"]);
  });

  it("should not render a client secret row or value even when the config holds one", () => {
    const { html, $ } = renderPage({ config: { ...config, clientSecret: CLIENT_SECRET } });

    expect($(".govuk-summary-list__row")).toHaveLength(4);
    expect($(".govuk-summary-list__key").text()).not.toMatch(/secret/i);
    expect(html).not.toContain(CLIENT_SECRET);
  });

  it("should link every Change action back to the form", () => {
    const { $ } = renderPage();

    const hrefs = $(".govuk-summary-list__actions a")
      .map((_, el) => $(el).attr("href"))
      .get();
    expect(hrefs).toEqual(Array(4).fill(`/manage-third-party-subscriber-oauth-config?userId=${USER_ID}&change=true`));
    expect($(".govuk-back-link").attr("href")).toBe(`/manage-third-party-subscriber-oauth-config?userId=${USER_ID}&change=true`);
  });
});
