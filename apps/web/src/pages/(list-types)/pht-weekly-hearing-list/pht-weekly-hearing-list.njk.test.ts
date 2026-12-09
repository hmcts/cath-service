import path from "node:path";
import { fileURLToPath } from "node:url";
import { phtWeeklyHearingListCy as cy, phtWeeklyHearingListEn as en } from "@hmcts/pht-weekly-hearing-list";
import { createTestEnvironment, render } from "@hmcts/test-support";
import { moduleRoot as webCoreModuleRoot } from "@hmcts/web-core/config";
import type { CheerioAPI } from "cheerio";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "pht-weekly-hearing-list.njk";
const webCoreViews = path.join(webCoreModuleRoot, "views");

const COLUMN = {
  date: 0,
  caseName: 1,
  hearingLength: 2,
  hearingType: 3,
  venue: 4,
  additionalInformation: 5
} as const;

function buildHearing(overrides: HearingOverrides = {}) {
  return {
    date: "01/01/2024",
    caseName: "Smith v NHS England",
    hearingLength: "1 day",
    hearingType: "Final hearing",
    venue: "Video hearing",
    additionalInformation: "Interpreter required",
    ...overrides
  };
}

function buildHeader(overrides: Record<string, string> = {}) {
  return {
    listTitle: "Primary Health Tribunal Weekly Hearing List",
    weekCommencingDate: "Monday 1 January 2024",
    lastUpdatedDate: "1 January 2024",
    lastUpdatedTime: "10:30am",
    ...overrides
  };
}

function renderList(hearings: unknown[] = [buildHearing()], overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    t: locale,
    en,
    cy,
    header: buildHeader(),
    hearings,
    dataSource: "MANUAL_UPLOAD",
    ...overrides
  });
}

function firstDataRowCells($: CheerioAPI) {
  return $("tbody.govuk-table__body tr")
    .first()
    .find("td")
    .map((_, el) => $(el).text().trim())
    .get();
}

function headerTexts($: CheerioAPI) {
  return $("thead th[scope='col']")
    .map((_, el) => $(el).text().trim())
    .get();
}

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([__dirname, webCoreViews]);
});

describe("pht-weekly-hearing-list.njk", () => {
  describe("Locale consistency", () => {
    it("should have the same keys in English and Welsh", () => {
      expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    });

    it("should have the same table header keys in English and Welsh", () => {
      expect(Object.keys(en.tableHeaders).sort()).toEqual(Object.keys(cy.tableHeaders).sort());
    });
  });

  describe("Page header", () => {
    it("should render the list title as the top-anchored h1", () => {
      const { $ } = renderList();

      expect($("h1")).toHaveLength(1);
      expect($("h1#top").text().trim()).toBe("Primary Health Tribunal Weekly Hearing List");
    });

    it("should render the FACT link with the configured text and trailing text", () => {
      const { $ } = renderList();

      const factLink = $(`a[href="${en.factLinkUrl}"]`);
      expect(factLink).toHaveLength(1);
      expect(factLink.text().trim()).toBe(en.factLinkText);
      expect(factLink.parent().text()).toContain(en.factAdditionalText);
    });

    it("should render the week commencing and last updated lines", () => {
      const { $ } = renderList();

      const bodyText = $(".govuk-body").text();
      expect(bodyText).toContain(`${en.listForWeekCommencing} Monday 1 January 2024`);
      expect(bodyText).toContain(`${en.lastUpdated} 1 January 2024 ${en.at} 10:30am`);
    });
  });

  describe("Important information", () => {
    it("should render an open details component with the title and text", () => {
      const { $ } = renderList();

      const details = $("details.govuk-details");
      expect(details).toHaveLength(1);
      expect(details.is("[open]")).toBe(true);
      expect(details.find(".govuk-details__summary-text").text().trim()).toBe(en.importantInformationTitle);
      expect(details.find(".govuk-details__text").text()).toContain(en.importantInformationText);
    });

    it("should open the guidance link in a new tab with the English prefix and new-tab text", () => {
      const { $ } = renderList([buildHearing()], { opensInNewTab: "(opens in new tab)" });

      const guidanceLink = $(`details.govuk-details a[href="${en.importantInformationLinkUrl}"]`);
      expect(guidanceLink).toHaveLength(1);
      expect(guidanceLink.attr("target")).toBe("_blank");
      expect(guidanceLink.attr("rel")).toBe("noopener noreferrer");
      expect(guidanceLink.text().trim()).toBe(`${en.importantInformationLinkText} (opens in new tab)`);
      expect(guidanceLink.parent().text()).toContain(en.importantInformationLinkPrefix);
      expect(guidanceLink.parent().text()).toContain(`${en.importantInformationLinkText} (opens in new tab).`);
    });
  });

  describe("Hearings table", () => {
    it("should render all six column headers in order", () => {
      const { $ } = renderList();

      expect(headerTexts($)).toEqual([
        en.tableHeaders.date,
        en.tableHeaders.caseName,
        en.tableHeaders.hearingLength,
        en.tableHeaders.hearingType,
        en.tableHeaders.venue,
        en.tableHeaders.additionalInformation
      ]);
    });

    it("should place each hearing field in its correct column", () => {
      const { $ } = renderList();

      const cells = firstDataRowCells($);
      expect(cells[COLUMN.date]).toBe("01/01/2024");
      expect(cells[COLUMN.caseName]).toBe("Smith v NHS England");
      expect(cells[COLUMN.hearingLength]).toBe("1 day");
      expect(cells[COLUMN.hearingType]).toBe("Final hearing");
      expect(cells[COLUMN.venue]).toBe("Video hearing");
      expect(cells[COLUMN.additionalInformation]).toBe("Interpreter required");
    });

    it("should render one row per hearing", () => {
      const { $ } = renderList([buildHearing({ caseName: "First v NHS" }), buildHearing({ caseName: "Second v NHS" })]);

      const rows = $("tbody.govuk-table__body tr");
      expect(rows).toHaveLength(2);
      const caseNames = rows.map((_, row) => $(row).find("td").eq(COLUMN.caseName).text().trim()).get();
      expect(caseNames).toEqual(["First v NHS", "Second v NHS"]);
    });

    it("should render the headers but no rows when there are no hearings", () => {
      const { $ } = renderList([]);

      expect($("thead th[scope='col']")).toHaveLength(6);
      expect($("tbody.govuk-table__body tr")).toHaveLength(0);
    });
  });

  describe("Footer", () => {
    it("should render the data source", () => {
      const { $ } = renderList([buildHearing()], { dataSource: "Manual Upload" });

      expect($("p.govuk-body-s").text().trim()).toBe(`${en.dataSource}: Manual Upload`);
    });

    it("should render a back-to-top link pointing at the main content", () => {
      const { $ } = renderList();

      const backToTop = $("a.app-back-to-top__link[href='#main-content']");
      expect(backToTop).toHaveLength(1);
      expect(backToTop.text()).toContain(en.backToTop);
    });
  });

  describe("Welsh rendering", () => {
    it("should render Welsh headings, table headers and footer", () => {
      const { $ } = renderList([buildHearing()], { header: buildHeader({ listTitle: cy.pageTitle }) }, cy);

      expect($("h1#top").text().trim()).toBe(cy.pageTitle);
      const bodyText = $(".govuk-body").text();
      expect(bodyText).toContain(cy.listForWeekCommencing);
      expect(bodyText).toContain(cy.lastUpdated);
      expect($("details.govuk-details .govuk-details__summary-text").text().trim()).toBe(cy.importantInformationTitle);
      expect($("h2.govuk-heading-s").text().trim()).toBe(cy.searchCasesTitle);
      expect(headerTexts($)).toEqual([
        cy.tableHeaders.date,
        cy.tableHeaders.caseName,
        cy.tableHeaders.hearingLength,
        cy.tableHeaders.hearingType,
        cy.tableHeaders.venue,
        cy.tableHeaders.additionalInformation
      ]);
      expect($("a.app-back-to-top__link").text()).toContain(cy.backToTop);
    });

    it("should open the guidance link in a new tab with the Welsh prefix and new-tab text", () => {
      const { $ } = renderList([buildHearing()], { opensInNewTab: "(yn agor mewn tab newydd)" }, cy);

      const guidanceLink = $(`details.govuk-details a[href="${cy.importantInformationLinkUrl}"]`);
      expect(guidanceLink).toHaveLength(1);
      expect(guidanceLink.attr("target")).toBe("_blank");
      expect(guidanceLink.attr("rel")).toBe("noopener noreferrer");
      expect(guidanceLink.text().trim()).toBe(`${cy.importantInformationLinkText} (yn agor mewn tab newydd)`);
      expect(guidanceLink.parent().text()).toContain(cy.importantInformationLinkPrefix);
      expect(guidanceLink.parent().text()).toContain(`${cy.importantInformationLinkText} (yn agor mewn tab newydd).`);
    });
  });
});

interface HearingOverrides {
  date?: string;
  caseName?: string;
  hearingLength?: string;
  hearingType?: string;
  venue?: string;
  additionalInformation?: string;
}
