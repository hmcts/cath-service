import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const buildData = (t: typeof en) => ({
  pageTitle: t.pageTitle,
  heading: t.heading,
  message: t.message,
  nextSteps: t.nextSteps,
  removeAnotherLink: t.removeAnotherLink,
  uploadFileLink: t.uploadFileLink,
  homeLink: t.homeLink
});

describe("remove-list-success template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([
      path.join(__dirname, "../../"), // pages directory
      path.join(__dirname, "../../../../../../libs/web-core/src/views") // layouts
    ]);
  });

  describe("English content", () => {
    it("should render the confirmation panel heading and message", () => {
      const data = buildData(en);

      const { $ } = render(env, "(admin)/remove-list-success/index.njk", data);

      const panel = $(".govuk-panel--confirmation");
      expect(panel).toHaveLength(1);
      expect($(".govuk-panel__title").text().trim()).toBe(en.heading);
      expect($(".govuk-panel__body").text().trim()).toBe(en.message);
    });

    it("should render the next steps prompt", () => {
      const data = buildData(en);

      const { $ } = render(env, "(admin)/remove-list-success/index.njk", data);

      expect($("p.govuk-body").first().text().trim()).toBe(en.nextSteps);
    });

    it("should render all three navigation links with default hrefs", () => {
      const data = buildData(en);

      const { $ } = render(env, "(admin)/remove-list-success/index.njk", data);

      const removeLink = $('a[href="/remove-list-search"]');
      expect(removeLink).toHaveLength(1);
      expect(removeLink.text().trim()).toBe(en.removeAnotherLink);

      const uploadLink = $('a[href="/manual-upload"]');
      expect(uploadLink).toHaveLength(1);
      expect(uploadLink.text().trim()).toBe(en.uploadFileLink);

      const homeLink = $('a[href="/admin-dashboard"]');
      expect(homeLink).toHaveLength(1);
      expect(homeLink.text().trim()).toBe(en.homeLink);
    });
  });
});
