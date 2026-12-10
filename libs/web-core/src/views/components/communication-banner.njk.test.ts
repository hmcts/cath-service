import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "../../locales/cy.js";
import { en } from "../../locales/en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "components/communication-banner.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.resolve(__dirname, "..")]);
});

function renderBanner(communicationMessages: unknown, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, { ...locale, communicationMessages });
}

describe("communication banner partial", () => {
  it("should render one neutral notification banner titled Important", () => {
    const { $ } = renderBanner(["Planned maintenance tonight"]);

    expect($(".govuk-notification-banner")).toHaveLength(1);
    expect($(".govuk-notification-banner").attr("role")).toBe("region");
    expect($(".govuk-notification-banner--success")).toHaveLength(0);
    expect($("#communication-banner-title").text().trim()).toBe("Important service update");
    expect($(".govuk-notification-banner").attr("aria-labelledby")).toBe("communication-banner-title");
  });

  it("should give the banner a distinct accessible name so it does not clash with other Important banners", () => {
    const { $ } = renderBanner(["Planned maintenance tonight"]);

    const hiddenSuffix = $("#communication-banner-title .govuk-visually-hidden");
    expect(hiddenSuffix).toHaveLength(1);
    expect(hiddenSuffix.text().trim()).toBe(en.communicationBanner.hiddenTitleSuffix);
    expect($("#communication-banner-title").clone().children().remove().end().text().trim()).toBe("Important");
  });

  it("should render the Welsh title when the cy locale is used", () => {
    const { $ } = renderBanner(["Gwaith cynnal a chadw heno"], cy);

    expect($("#communication-banner-title").text().trim()).toBe(`Pwysig ${cy.communicationBanner.hiddenTitleSuffix}`);
  });

  it("should render every message as a paragraph in one banner, in order", () => {
    const { $ } = renderBanner(["First", "Second", "Third"]);

    const paragraphs = $(".govuk-notification-banner__content p.govuk-body");
    expect($(".govuk-notification-banner")).toHaveLength(1);
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs.map((_, el) => $(el).text()).get()).toEqual(["First", "Second", "Third"]);
  });

  it("should render message markup as escaped text", () => {
    const { $ } = renderBanner(['<script>alert("x")</script><b>bold</b>']);

    expect($(".govuk-notification-banner script")).toHaveLength(0);
    expect($(".govuk-notification-banner b")).toHaveLength(0);
    expect($(".govuk-notification-banner__content p").text()).toBe('<script>alert("x")</script><b>bold</b>');
  });

  it.each([
    ["undefined", undefined],
    ["empty", []]
  ])("should render nothing when the messages are %s", (_label, messages) => {
    const { $ } = renderBanner(messages);

    expect($(".govuk-notification-banner")).toHaveLength(0);
  });

  it("should have the same banner locale keys in English and Welsh", () => {
    expect(Object.keys(en.communicationBanner).sort()).toEqual(Object.keys(cy.communicationBanner).sort());
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
  });
});
