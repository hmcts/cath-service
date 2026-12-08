import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const TEMPLATE = "pdf-template.njk";
const COLUMN = { appellant: 0, appealReference: 1, caseType: 2, hearingType: 3, hearingTime: 4, tribunal: 5, additionalInformation: 6 } as const;

type CheerioApi = ReturnType<typeof render>["$"];

function buildHearing(overrides: Record<string, string> = {}) {
  return {
    appellant: "A Smith",
    appealReferenceNumber: "AST/2026/001",
    caseType: "Section 4",
    hearingType: "Substantive",
    hearingTime: "10am",
    tribunal: "Asylum Support Tribunal",
    additionalInformation: "Remote hearing",
    ...overrides
  };
}

function renderPdf(hearings: unknown[], locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    t: locale,
    pdfStyles: "",
    dataSource: "Manual Upload",
    header: { listTitle: locale.pageTitle, listForDate: "1 January 2026", lastUpdatedDate: "1 January 2026", lastUpdatedTime: "12pm" },
    hearings
  });
}

function headerTexts($: CheerioApi): string[] {
  return $("thead th")
    .map((_, el) => $(el).text().trim())
    .get();
}

function firstRowCells($: CheerioApi): string[] {
  return $("tbody tr")
    .first()
    .find("td")
    .map((_, el) => $(el).text().trim())
    .get();
}

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([__dirname]);
});

describe("AST Daily Hearing List PDF template", () => {
  it.each([
    ["en", en],
    ["cy", cy]
  ])("should render the %s Tribunal header between Hearing time and Additional information", (_, locale) => {
    const { $ } = renderPdf([buildHearing()], locale);

    expect(headerTexts($)).toEqual([
      locale.tableHeaders.appellant,
      locale.tableHeaders.appealReferenceNumber,
      locale.tableHeaders.caseType,
      locale.tableHeaders.hearingType,
      locale.tableHeaders.hearingTime,
      locale.tableHeaders.tribunal,
      locale.tableHeaders.additionalInformation
    ]);
  });

  it("should render the Welsh Tribunal header as Tribiwnlys", () => {
    const { $ } = renderPdf([buildHearing()], cy);

    expect(headerTexts($)[COLUMN.tribunal]).toBe("Tribiwnlys");
  });

  it("should place the tribunal value in the Tribunal column", () => {
    const { $ } = renderPdf([buildHearing()]);

    const cells = firstRowCells($);
    expect(cells[COLUMN.hearingTime]).toBe("10am");
    expect(cells[COLUMN.tribunal]).toBe("Asylum Support Tribunal");
    expect(cells[COLUMN.additionalInformation]).toBe("Remote hearing");
  });

  it("should render an empty tribunal cell without collapsing columns", () => {
    const { $ } = renderPdf([buildHearing({ tribunal: "" })]);

    const cells = firstRowCells($);
    expect(cells).toHaveLength(7);
    expect(cells[COLUMN.tribunal]).toBe("");
    expect(cells[COLUMN.additionalInformation]).toBe("Remote hearing");
  });

  it("should not render the table when there are no hearings", () => {
    const { $ } = renderPdf([]);

    expect($("table")).toHaveLength(0);
  });
});
