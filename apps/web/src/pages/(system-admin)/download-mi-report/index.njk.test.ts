import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/download-mi-report/index.njk";

function baseData(t: typeof en) {
  return {
    ...t,
    periodItems: t.periodOptions.map((option) => ({ value: option.value, text: option.text })),
    reportTypeItems: t.reportTypeOptions.map((option) => ({ value: option.value, text: option.text }))
  };
}

describe("download-mi-report template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  it("should render the heading and both select dropdowns with all options", () => {
    const { $ } = render(env, TEMPLATE, baseData(en));

    expect($("h1").text()).toContain(en.title);
    expect($('select[name="period"] option')).toHaveLength(en.periodOptions.length);
    expect($('select[name="reportType"] option')).toHaveLength(en.reportTypeOptions.length);
    expect($('select[name="period"] option[value="all"]')).toHaveLength(1);
    expect($('select[name="reportType"] option[value="all-data"]')).toHaveLength(1);
  });

  it("should render the deleted-accounts option with its English label", () => {
    const { $ } = render(env, TEMPLATE, baseData(en));

    const option = $('select[name="reportType"] option[value="deleted-accounts"]');
    expect(option).toHaveLength(1);
    expect(option.text()).toContain("Deleted accounts");
  });

  it("should not render an error summary in the default state", () => {
    const { $ } = render(env, TEMPLATE, baseData(en));

    assertNoErrors($);
  });

  it("should render the error summary with both messages when validation fails", () => {
    const { $ } = render(env, TEMPLATE, {
      ...baseData(en),
      errors: [
        { text: en.periodError, href: "#period" },
        { text: en.reportTypeError, href: "#reportType" }
      ]
    });

    assertErrorSummary($, [en.periodError, en.reportTypeError]);
  });
});
