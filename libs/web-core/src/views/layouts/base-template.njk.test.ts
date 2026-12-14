import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import { load } from "cheerio";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "../../locales/en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "layouts/base-template.njk";
const IDLE_ATTRIBUTE = "data-session-idle-ms";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.resolve(__dirname, "..")]);
});

describe("base-template body attributes", () => {
  it("should set the idle duration on body when authenticated", () => {
    const { $ } = render(env, TEMPLATE, { isAuthenticated: true, sessionIdleMs: 590000 });

    expect($("body").attr(IDLE_ATTRIBUTE)).toBe("590000");
  });

  it("should not set the idle duration for an anonymous user", () => {
    const { $ } = render(env, TEMPLATE, { isAuthenticated: false, sessionIdleMs: 590000 });

    expect($("body").attr(IDLE_ATTRIBUTE)).toBeUndefined();
  });

  it("should not set the idle duration when the route is not tracked", () => {
    const { $ } = render(env, TEMPLATE, { isAuthenticated: true });

    expect($("body").attr(IDLE_ATTRIBUTE)).toBeUndefined();
  });

  it("should render a zero idle duration, which the client ignores", () => {
    const { $ } = render(env, TEMPLATE, { isAuthenticated: true, sessionIdleMs: 0 });

    expect($("body").attr(IDLE_ATTRIBUTE)).toBe("0");
  });

  it("should keep the govuk template body class", () => {
    const { $ } = render(env, TEMPLATE, { isAuthenticated: true, sessionIdleMs: 590000 });

    expect($("body").hasClass("govuk-template__body")).toBe(true);
  });
});

describe("base-template session timeout dialog", () => {
  const SIGNED_IN = { ...en, isAuthenticated: true, sessionIdleMs: 590000, sessionWarningMs: 300000, sessionRedirectType: "SSO" };

  it("should include the timeout warning dialog for a signed-in user", () => {
    const { $ } = render(env, TEMPLATE, SIGNED_IN);

    expect($("dialog#session-timeout-dialog")).toHaveLength(1);
    expect($("dialog#session-timeout-dialog").attr("data-redirect-type")).toBe("SSO");
  });

  it("should place the dialog outside the main content", () => {
    const { $ } = render(env, TEMPLATE, SIGNED_IN);

    expect($("main #session-timeout-dialog")).toHaveLength(0);
  });

  it("should not include the dialog for an anonymous user", () => {
    const { $ } = render(env, TEMPLATE, { ...SIGNED_IN, isAuthenticated: false });

    expect($("dialog#session-timeout-dialog")).toHaveLength(0);
  });

  it("should not include the dialog when the route is not tracked", () => {
    const { $ } = render(env, TEMPLATE, { ...SIGNED_IN, sessionIdleMs: undefined });

    expect($("dialog#session-timeout-dialog")).toHaveLength(0);
  });
});

describe("base-template communication banner", () => {
  function renderChild(data: object) {
    const html = env.renderString('{% extends "layouts/base-template.njk" %}{% block content %}<h1 id="child-heading">Child page</h1>{% endblock %}', data);
    return load(html);
  }

  it("should keep the main content landmark", () => {
    const { $ } = render(env, TEMPLATE, { ...en, communicationMessages: ["Planned maintenance"] });

    expect($("main#main-content")).toHaveLength(1);
    expect($("main#main-content").hasClass("govuk-main-wrapper")).toBe(true);
  });

  it("should render the banner inside main before the page content", () => {
    const { $ } = render(env, TEMPLATE, { ...en, title: "Page heading", communicationMessages: ["Planned maintenance"] });

    const children = $("main#main-content").children();
    expect($("main#main-content .govuk-notification-banner")).toHaveLength(1);
    expect(children.first().hasClass("govuk-notification-banner")).toBe(true);
    expect($("main#main-content h1.govuk-heading-l").text()).toBe("Page heading");
  });

  it("should render the banner when a child template overrides content", () => {
    const $ = renderChild({ ...en, communicationMessages: ["Planned maintenance"] });

    expect($("main#main-content .govuk-notification-banner p").text()).toBe("Planned maintenance");
    expect($("main#main-content").children().first().hasClass("govuk-notification-banner")).toBe(true);
    expect($("main#main-content #child-heading")).toHaveLength(1);
  });

  it.each([
    ["errors", { errors: [{ text: "Enter a name", href: "#name" }] }],
    ["error", { error: "Select a court" }],
    ["errorList", { errorList: [{ text: "Enter a name", href: "#name" }] }]
  ])("should not render the banner when the page has %s, so the error summary comes first", (_name, errorData) => {
    const { $ } = render(env, TEMPLATE, { ...en, communicationMessages: ["Planned maintenance"], ...errorData });

    expect($("main#main-content .govuk-notification-banner")).toHaveLength(0);
  });

  it("should pass mainClasses, mainLang and mainAttributes through to main", () => {
    const { $ } = render(env, TEMPLATE, {
      ...en,
      mainClasses: "app-main-class",
      mainLang: "cy",
      mainAttributes: { "data-module": "app-main" }
    });

    const main = $("main#main-content");
    expect(main.hasClass("govuk-main-wrapper")).toBe(true);
    expect(main.hasClass("app-main-class")).toBe(true);
    expect(main.attr("lang")).toBe("cy");
    expect(main.attr("data-module")).toBe("app-main");
  });

  it("should not render a banner when there are no messages", () => {
    const { $ } = render(env, TEMPLATE, { ...en });

    expect($("main#main-content .govuk-notification-banner")).toHaveLength(0);
  });
});
