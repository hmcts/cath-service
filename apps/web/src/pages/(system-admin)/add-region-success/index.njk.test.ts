import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/add-region-success/index.njk";

describe("add-region-success template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  describe("English content", () => {
    it("should render the success panel and next-step links", () => {
      const data = { ...en, regionSuccess: { name: "London" } };

      const { $ } = render(env, TEMPLATE, data);

      expect($(".govuk-panel__title").text()).toContain(en.successBannerTitle);
      expect($("h2").text()).toContain(en.nextStepsTitle);
      expect($('a[href="/add-region"]').text()).toContain(en.addAnotherText);
      expect($('a[href="/add-jurisdiction"]').text()).toContain(en.addJurisdictionText);
      expect($('a[href="/reference-data-upload"]').text()).toContain(en.backToUploadText);
      assertNoErrors($);
    });
  });
});
