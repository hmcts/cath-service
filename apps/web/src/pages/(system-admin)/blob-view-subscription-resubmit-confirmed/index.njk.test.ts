import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/blob-view-subscription-resubmit-confirmed/index.njk";

type Action = keyof typeof en.actions;

function buildData(action: Action) {
  const { actions, ...content } = en;
  return { ...content, ...actions[action] };
}

describe("blob-view-subscription-resubmit-confirmed template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  describe("English content", () => {
    it.each([
      ["resubmit", "Submission re-submitted"],
      ["courtel", "Publication sent to Courtel"],
      ["third-party", "Publication sent to third party subscribers"],
      ["email", "Subscription email sent"]
    ] as const)("should render the %s panel heading with no body text", (action, heading) => {
      const { $ } = render(env, TEMPLATE, buildData(action));

      const panel = $(".govuk-panel--confirmation");
      expect(panel).toHaveLength(1);
      expect(panel.find(".govuk-panel__title").text().trim()).toBe(heading);
      expect(panel.find(".govuk-panel__body")).toHaveLength(0);
      expect($("title").text()).toContain(heading);
    });

    it("should render the next steps text and link to locations", () => {
      const { $ } = render(env, TEMPLATE, buildData("courtel"));

      expect($("body").text()).toContain(en.successNextSteps);
      const link = $('a[href="/blob-view-locations"]');
      expect(link).toHaveLength(1);
      expect(link.text()).toContain(en.successLinkToLocations);
    });

    it("should not render an error summary", () => {
      const { $ } = render(env, TEMPLATE, buildData("email"));

      assertNoErrors($);
    });
  });
});
