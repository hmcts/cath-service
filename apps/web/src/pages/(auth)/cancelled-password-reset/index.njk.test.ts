import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(auth)/cancelled-password-reset/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("cancelled-password-reset template", () => {
  it("should render the heading and body text", () => {
    const { $ } = render(env, TEMPLATE, { ...en });

    expect($("h1")).toHaveLength(1);
    expect($("h1").text()).toContain(en.heading);
    expect($(".govuk-body").text()).toContain(en.bodyText);
  });

  it("should render a sign in button linking to the media sign in", () => {
    const { $ } = render(env, TEMPLATE, { ...en });

    const button = $("a#buttonForSignIn.govuk-button");
    expect(button).toHaveLength(1);
    expect(button.attr("href")).toBe("/b2c-login");
    expect(button.text()).toContain(en.buttonText);
  });

  it("should use the page title in the document title", () => {
    const { $ } = render(env, TEMPLATE, { ...en });

    expect($("title").text()).toContain(en.pageTitle);
  });

  it("should render Welsh content when the cy locale is used", () => {
    const { $ } = render(env, TEMPLATE, { ...cy });

    expect($("h1").text()).toContain(cy.heading);
    expect($(".govuk-body").text()).toContain(cy.bodyText);
    expect($("a#buttonForSignIn").text()).toContain(cy.buttonText);
  });
});
