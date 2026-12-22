import path from "node:path";
import { fileURLToPath } from "node:url";
import { etFortnightlyListCy as cy, etFortnightlyListEn as en } from "@hmcts/et-fortnightly-list";
import { assertAccordionSectionsLinked, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "et-fortnightly-list.njk";

function buildRow(overrides: Record<string, unknown> = {}) {
  return {
    sittingTime: "10:00am",
    durationAsHours: 1,
    durationAsMinutes: 0,
    caseNumber: "1234567/2026",
    applicant: "Claimant A",
    respondent: "Respondent B",
    hearingType: "Hearing",
    hearingPlatform: "In person",
    ...overrides
  };
}

function buildDay({ sittingDate = "Monday 13 July 2026", rows = [buildRow()] }: { sittingDate?: string; rows?: unknown[] } = {}) {
  return { sittingDate, rows };
}

function buildCourt({ courtName = "Test Tribunal", days = [buildDay()] }: { courtName?: string; days?: unknown[] } = {}) {
  return { courtName, addressLines: ["1 Tribunal Street"], days };
}

function renderList(courts: unknown[], locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    t: locale,
    en,
    cy,
    header: { regionName: "London Central", addressLines: [], contentDate: "13 July 2026", lastUpdated: "13 July 2026 at 9:00am" },
    openJustice: { venueName: "Test Venue", email: "test@example.com", phone: "01234 567890" },
    courts,
    dataSource: "Test Source"
  });
}

let env: nunjucks.Environment;

beforeEach(() => {
  const webCoreViews = path.resolve(__dirname, "../../../../../../libs/web-core/src/views");
  env = createTestEnvironment([__dirname, webCoreViews]);
});

describe("et-fortnightly-list template", () => {
  describe("Accessibility", () => {
    it("should link each accordion section to its content when there are several days and courts", () => {
      const { $ } = renderList([
        buildCourt({ days: [buildDay({ sittingDate: "Monday 13 July 2026" }), buildDay({ sittingDate: "Tuesday 14 July 2026" })] }),
        buildCourt({ courtName: "Second Tribunal" })
      ]);

      expect($(".govuk-accordion")).toHaveLength(2);
      expect($(".govuk-accordion__section-content")).toHaveLength(3);
      assertAccordionSectionsLinked($);
    });

    it("should not make section content focusable when it does not scroll", () => {
      const { $ } = renderList([buildCourt()]);

      expect($(".govuk-accordion__section-content").attr("tabindex")).toBeUndefined();
    });
  });
});
