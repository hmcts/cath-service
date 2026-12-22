import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { civilAndFamilyDailyCauseListCy as cy, civilAndFamilyDailyCauseListEn as en } from "@hmcts/civil-and-family-daily-cause-list";
import { assertAccordionSectionsLinked, createTestEnvironment, render } from "@hmcts/test-support";
import type { CheerioAPI } from "cheerio";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "civil-and-family-daily-cause-list.njk";

interface CaseOverrides {
  caseNumber?: string;
  caseName?: string;
  caseSequenceIndicator?: string;
  caseType?: string;
  applicant?: string;
  applicantRepresentative?: string;
  respondent?: string;
  respondentRepresentative?: string;
  formattedReportingRestriction?: string;
}

interface SittingOverrides {
  time?: string;
  durationAsHours?: number;
  durationAsMinutes?: number;
  caseHearingChannel?: string;
  hearingType?: string;
  cases?: ReturnType<typeof buildCase>[];
}

// Fixture builders — each layer defaults to a realistic minimal shape and only
// the varied leaf fields are passed per test, keeping the deep artefact tree
// (courtLists → courtHouse → courtRoom → session → sitting → hearing → case)
// out of individual tests.
function buildCase(overrides: CaseOverrides = {}) {
  return {
    caseNumber: "T123",
    caseName: "Test v Test",
    caseType: "Civil",
    applicant: "",
    respondent: "",
    ...overrides
  };
}

function buildSitting({
  time = "10:00am",
  durationAsHours = 1,
  durationAsMinutes = 0,
  caseHearingChannel = "In person",
  hearingType = "Trial",
  cases
}: SittingOverrides = {}) {
  return {
    time,
    durationAsHours,
    durationAsMinutes,
    caseHearingChannel,
    hearing: [{ hearingType, case: cases ?? [buildCase()] }]
  };
}

function buildSession({
  courtRoomName = "Court 1",
  formattedJudiciaries = "",
  sittings
}: {
  courtRoomName?: string;
  formattedJudiciaries?: string;
  sittings?: unknown[];
} = {}) {
  return {
    courtRoomName,
    session: [{ formattedJudiciaries, sittings: sittings ?? [buildSitting()] }]
  };
}

function buildCourtHouse({
  courtHouseName = "Test Court",
  courtHouseAddress = { line: ["Test Address"], postCode: "TC1 1AA" },
  courtRoom = [buildSession()]
}: {
  courtHouseName?: string;
  courtHouseAddress?: Record<string, unknown> | null;
  courtRoom?: unknown[];
} = {}) {
  const courtHouse: Record<string, unknown> = { courtHouseName, courtRoom };
  if (courtHouseAddress) {
    courtHouse.courtHouseAddress = courtHouseAddress;
  }
  return { courtHouse };
}

function baseData(locale: typeof en | typeof cy = en) {
  return {
    t: locale,
    en,
    cy,
    header: {
      locationName: "Test Court",
      addressLines: ["123 Test Street", "Test City", "TC1 1AA"],
      contentDate: "10 July 2026",
      lastUpdated: "10 July 2026 at 9:00am"
    },
    openJustice: {
      venueName: "Test Venue",
      email: "test@example.com",
      phone: "01234 567890"
    },
    dataSource: "Test Source"
  };
}

function renderList(courtLists: unknown[], overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, { ...baseData(locale), ...overrides, listData: { courtLists } });
}

// The rendered hearings table columns, in order.
const COLUMN = { time: 0, caseRef: 1, caseName: 2, caseType: 3, hearingType: 4, location: 5, duration: 6, applicant: 7, respondent: 8 } as const;

function firstDataRowCells($: CheerioAPI) {
  return $("tbody.govuk-table__body tr")
    .first()
    .find("td")
    .map((_, el) => $(el).text().trim())
    .get();
}

function courtHouseBlock($: CheerioAPI) {
  return $("#court-lists-container > div.govuk-\\!-margin-bottom-6");
}

// The address paragraph joins its parts with <br>, so split on the tag rather than
// reading the collapsed text, which would run the lines together.
function courtHouseAddressParts($: CheerioAPI) {
  return (courtHouseBlock($).find("p.govuk-body").html() ?? "")
    .split("<br>")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

let env: nunjucks.Environment;

beforeEach(() => {
  const webCoreViews = path.resolve(__dirname, "../../../../../../libs/web-core/src/views");
  env = createTestEnvironment([__dirname, webCoreViews]);
});

describe("civil-and-family-daily-cause-list template", () => {
  describe("Template file", () => {
    it("should exist", () => {
      expect(existsSync(path.join(__dirname, TEMPLATE))).toBe(true);
    });
  });

  describe("Locale consistency", () => {
    it("should have the same keys in English and Welsh", () => {
      expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    });

    it("should use https URLs", () => {
      expect(en.factLinkUrl).toMatch(/^https:\/\//);
      expect(en.openJusticeLink).toMatch(/^https:\/\//);
      expect(cy.factLinkUrl).toMatch(/^https:\/\//);
      expect(cy.openJusticeLink).toMatch(/^https:\/\//);
    });
  });

  describe("Page header", () => {
    it("should render the heading with the page title and location name", () => {
      const { $ } = renderList([]);

      const heading = $("h2.govuk-heading-l").first().text();
      expect(heading).toContain(en.pageTitle);
      expect(heading).toContain("Test Court");
    });

    it("should render the FACT link with the configured text and URL", () => {
      const { $ } = renderList([]);

      const factLink = $(`a[href="${en.factLinkUrl}"]`);
      expect(factLink).toHaveLength(1);
      expect(factLink.text()).toContain(en.factLinkText);
    });

    it("should render the open justice link and search cases input", () => {
      const { $ } = renderList([]);

      expect($(`a[href="${en.openJusticeLink}"]`)).toHaveLength(1);
      expect($("h2.govuk-heading-m").text()).toContain(en.searchCases);
      expect($("#case-search-input")).toHaveLength(1);
    });

    it("should render the data source", () => {
      const { $ } = renderList([], { dataSource: "Civil Data Platform" });

      const footer = $("p.govuk-body")
        .filter((_, el) => $(el).text().includes(en.dataSource))
        .text();
      expect(footer).toContain(en.dataSource);
      expect(footer).toContain("Civil Data Platform");
    });

    it("should render exactly the header address lines it is given", () => {
      const { $ } = renderList([], { header: { ...baseData().header, addressLines: ["1 Venue Street", "VN1 1AA"] } });

      const addressParagraph = $("p.govuk-body")
        .filter((_, el) => $(el).text().includes("1 Venue Street"))
        .first();
      expect(
        addressParagraph
          .html()
          ?.split("<br>")
          .map((part) => part.trim())
      ).toEqual(["1 Venue Street", "VN1 1AA"]);
    });
  });

  describe("Important information", () => {
    it("should name the open justice venue in the details block", () => {
      const { $ } = renderList([], { openJustice: { venueName: "Barnet Civil and Family Courts Centre", email: "cf@example.com", phone: "0300 123 5577" } });

      const details = $("details.govuk-details");
      expect(details).toHaveLength(1);
      expect(details.find(".govuk-details__summary-text").text()).toContain(en.importantInformation);
      expect(details.text()).toContain(en.openJusticeContact("Barnet Civil and Family Courts Centre", "cf@example.com", "0300 123 5577"));
    });

    it("should name the open justice venue in the Welsh details block", () => {
      const { $ } = renderList([], { openJustice: { venueName: "Llys Prawf", email: "cf@example.com", phone: "0300 123 5577" } }, cy);

      const details = $("details.govuk-details");
      expect(details.find(".govuk-details__summary-text").text()).toContain(cy.importantInformation);
      expect(details.text()).toContain(cy.openJusticeContact("Llys Prawf", "cf@example.com", "0300 123 5577"));
    });
  });

  describe("Back to top link", () => {
    it("should link to the main content after the data source", () => {
      const { $ } = renderList([]);
      const link = $(".app-back-to-top a");

      expect(link).toHaveLength(1);
      expect(link.attr("href")).toBe("#main-content");
      expect(link.text()).toContain(en.linkToTop);
    });

    it("should render the Welsh back to top text when the cy locale is used", () => {
      const { $ } = renderList([], {}, cy);

      expect($(".app-back-to-top a").text()).toContain(cy.linkToTop);
    });
  });

  describe("Court house address variations", () => {
    it("should render the court house name and full address as one block", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtHouseName: "Main Court House",
          courtHouseAddress: { line: ["1 Court Street", "Building B"], town: "London", county: "Greater London", postCode: "SW1A 1AA" },
          courtRoom: []
        })
      ]);

      const block = courtHouseBlock($);
      expect(block.find("h2.govuk-heading-l").text()).toContain("Main Court House");
      expect(block.find("p.govuk-body")).toHaveLength(1);
      expect(courtHouseAddressParts($)).toEqual(["1 Court Street", "Building B", "London", "Greater London", "SW1A 1AA"]);
      expect(block.find("p.govuk-body br")).toHaveLength(4);
    });

    it("should render the address lines, town and postcode when no county is supplied", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtHouseName: "Branch Court",
          courtHouseAddress: { line: ["2 Branch Road"], town: "Manchester", postCode: "M1 1AA" },
          courtRoom: []
        })
      ]);

      expect(courtHouseBlock($).find("p.govuk-body")).toHaveLength(1);
      expect(courtHouseAddressParts($)).toEqual(["2 Branch Road", "Manchester", "M1 1AA"]);
      expect(courtHouseBlock($).find("p.govuk-body br")).toHaveLength(2);
    });

    it("should end the address at the county with no trailing break when no address lines or postcode are supplied", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtHouseName: "Town Only Court",
          courtHouseAddress: { town: "Leeds", county: "West Yorkshire" },
          courtRoom: []
        })
      ]);

      const address = courtHouseBlock($).find("p.govuk-body");
      expect(courtHouseBlock($).find("h2.govuk-heading-l").text()).toContain("Town Only Court");
      expect(courtHouseAddressParts($)).toEqual(["Leeds", "West Yorkshire"]);
      expect(address.find("br")).toHaveLength(1);
      expect(address.html()?.trim().endsWith("<br>")).toBe(false);
    });

    it("should skip empty address parts", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtHouseName: "Simple Court",
          courtHouseAddress: { line: ["", "Valid Line", ""], postCode: "AB1 2CD" },
          courtRoom: []
        })
      ]);

      expect(courtHouseAddressParts($)).toEqual(["Valid Line", "AB1 2CD"]);
      expect(courtHouseBlock($).find("p.govuk-body br")).toHaveLength(1);
    });

    it("should render the heading but no address paragraph when every address part is empty", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtHouseName: "Empty Address Court",
          courtHouseAddress: { line: ["", ""], town: "", county: "", postCode: "" },
          courtRoom: []
        })
      ]);

      expect(courtHouseBlock($).find("h2.govuk-heading-l").text()).toContain("Empty Address Court");
      expect(courtHouseBlock($).find("p.govuk-body")).toHaveLength(0);
    });

    it("should escape HTML in address values", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtHouseName: "Escaped Court",
          courtHouseAddress: { line: ["<b>Court</b> & Co"], postCode: "E1 1AA" },
          courtRoom: []
        })
      ]);

      const address = courtHouseBlock($).find("p.govuk-body");
      expect(address.find("b")).toHaveLength(0);
      expect(address.text()).toContain("<b>Court</b> & Co");
    });

    it("should not render the court house block when the address is missing", () => {
      const { $ } = renderList([buildCourtHouse({ courtHouseName: "Address-less Court", courtHouseAddress: null, courtRoom: [] })]);

      expect($("#court-lists-container h2.govuk-heading-l")).toHaveLength(0);
      expect($("#court-lists-container").text()).not.toContain("Address-less Court");
    });
  });

  describe("Session judiciary variations", () => {
    it("should include the judiciary in the section heading when present", () => {
      const { $ } = renderList([buildCourtHouse({ courtRoom: [buildSession({ courtRoomName: "Court 1", formattedJudiciaries: "Judge Smith" })] })]);

      const heading = $(".govuk-accordion__section-button").text().replace(/\s+/g, " ").trim();
      expect(heading).toBe(`Court 1, ${en.beforeJudge}: Judge Smith`);
    });

    it("should render only the court room name when no judiciary is provided", () => {
      const { $ } = renderList([buildCourtHouse({ courtRoom: [buildSession({ courtRoomName: "Court 2", formattedJudiciaries: "" })] })]);

      const heading = $(".govuk-accordion__section-button").text().replace(/\s+/g, " ").trim();
      expect(heading).toBe("Court 2");
      expect(heading).not.toContain(en.beforeJudge);
    });
  });

  describe("Hearings table", () => {
    it("should render the table headers in order", () => {
      const { $ } = renderList([buildCourtHouse()]);

      const headers = $("thead th")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headers).toEqual([en.time, en.caseRef, en.caseName, en.caseType, en.hearingType, en.location, en.duration, en.applicant, en.respondent]);
    });

    it("should place each case field in its correct column", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [
            buildSession({
              sittings: [
                buildSitting({
                  time: "10:00am",
                  caseHearingChannel: "In person",
                  hearingType: "Trial",
                  cases: [buildCase({ caseNumber: "T123", caseName: "Smith v Jones", caseType: "Civil" })]
                })
              ]
            })
          ]
        })
      ]);

      const cells = firstDataRowCells($);
      expect(cells[COLUMN.time]).toBe("10:00am");
      expect(cells[COLUMN.caseRef]).toBe("T123");
      expect(cells[COLUMN.caseName]).toBe("Smith v Jones");
      expect(cells[COLUMN.caseType]).toBe("Civil");
      expect(cells[COLUMN.hearingType]).toBe("Trial");
      expect(cells[COLUMN.location]).toBe("In person");
    });

    it("should render a row per case across multiple hearings and cases", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [
            buildSession({
              sittings: [
                {
                  time: "10:00am",
                  durationAsHours: 1,
                  durationAsMinutes: 0,
                  caseHearingChannel: "In person",
                  hearing: [
                    {
                      hearingType: "Trial",
                      case: [buildCase({ caseNumber: "T123", caseName: "Case One" }), buildCase({ caseNumber: "T124", caseName: "Case Two" })]
                    },
                    { hearingType: "Mention", case: [buildCase({ caseNumber: "M456", caseName: "Case Three" })] }
                  ]
                }
              ]
            })
          ]
        })
      ]);

      const caseRefs = $("tbody.govuk-table__body tr")
        .map((_, row) => $(row).find("td").eq(COLUMN.caseRef).text().trim())
        .get();
      expect(caseRefs).toEqual(["T123", "T124", "M456"]);
    });
  });

  describe("Duration variations", () => {
    function durationCell(durationAsHours: number, durationAsMinutes: number) {
      const { $ } = renderList([buildCourtHouse({ courtRoom: [buildSession({ sittings: [buildSitting({ durationAsHours, durationAsMinutes })] })] })]);
      return firstDataRowCells($)[COLUMN.duration];
    }

    it("should render hours only (plural)", () => {
      expect(durationCell(2, 0)).toBe("2 hours");
    });

    it("should render hour only (singular)", () => {
      expect(durationCell(1, 0)).toBe("1 hour");
    });

    it("should render minutes only (plural)", () => {
      expect(durationCell(0, 30)).toBe("30 mins");
    });

    it("should render minute only (singular)", () => {
      expect(durationCell(0, 1)).toBe("1 min");
    });

    it("should render hours and minutes", () => {
      expect(durationCell(2, 45)).toBe("2 hours 45 mins");
    });
  });

  describe("Case variations", () => {
    it("should append the sequence indicator to the case name when present", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [buildSession({ sittings: [buildSitting({ cases: [buildCase({ caseName: "Smith v Jones", caseSequenceIndicator: "2 of 3" })] })] })]
        })
      ]);

      expect(firstDataRowCells($)[COLUMN.caseName]).toBe("Smith v Jones [2 of 3]");
    });

    it("should render the case name without brackets when no sequence indicator", () => {
      const { $ } = renderList([
        buildCourtHouse({ courtRoom: [buildSession({ sittings: [buildSitting({ cases: [buildCase({ caseName: "Brown v White" })] })] })] })
      ]);

      expect(firstDataRowCells($)[COLUMN.caseName]).toBe("Brown v White");
    });

    it("should render applicant with legal advisor", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [
            buildSession({ sittings: [buildSitting({ cases: [buildCase({ applicant: "John Green", applicantRepresentative: "Smith & Co Solicitors" })] })] })
          ]
        })
      ]);

      const applicantCell = firstDataRowCells($)[COLUMN.applicant].replace(/\s+/g, " ");
      expect(applicantCell).toBe(`John Green, ${en.legalAdvisor}: Smith & Co Solicitors`);
    });

    it("should render respondent with legal advisor", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [
            buildSession({ sittings: [buildSitting({ cases: [buildCase({ respondent: "Mary Blue", respondentRepresentative: "Jones Legal LLP" })] })] })
          ]
        })
      ]);

      const respondentCell = firstDataRowCells($)[COLUMN.respondent].replace(/\s+/g, " ");
      expect(respondentCell).toBe(`Mary Blue, ${en.legalAdvisor}: Jones Legal LLP`);
    });

    it("should leave the party cells empty when there are no parties", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [buildSession({ sittings: [buildSitting({ cases: [buildCase({ caseName: "Orange v Purple", applicant: "", respondent: "" })] })] })]
        })
      ]);

      const cells = firstDataRowCells($);
      expect(cells[COLUMN.caseName]).toBe("Orange v Purple");
      expect(cells[COLUMN.applicant]).toBe("");
      expect(cells[COLUMN.respondent]).toBe("");
    });
  });

  describe("Reporting restriction row", () => {
    it("should render a restriction row spanning the table when a restriction is present", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [
            buildSession({
              sittings: [
                buildSitting({ cases: [buildCase({ caseName: "Restricted Case", formattedReportingRestriction: "Section 39 applies, Section 11 applies" })] })
              ]
            })
          ]
        })
      ]);

      const restrictionCell = $("tbody.govuk-table__body td[colspan]");
      expect(restrictionCell).toHaveLength(1);
      expect(restrictionCell.attr("colspan")).toBe("9");
      expect(restrictionCell.find("strong").text()).toContain(en.reportingRestrictions);
      expect(restrictionCell.text()).toContain("Section 39 applies, Section 11 applies");
    });

    it("should not render a restriction row when the restriction is empty", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtRoom: [buildSession({ sittings: [buildSitting({ cases: [buildCase({ caseName: "Normal Case", formattedReportingRestriction: "" })] })] })]
        })
      ]);

      expect(firstDataRowCells($)[COLUMN.caseName]).toBe("Normal Case");
      expect($("tbody.govuk-table__body td[colspan]")).toHaveLength(0);
    });
  });

  describe("Welsh rendering", () => {
    it("should render Welsh headings, table headers and labels", () => {
      const { $ } = renderList([buildCourtHouse({ courtRoom: [buildSession({ courtRoomName: "Court 1", formattedJudiciaries: "Barnwr Jones" })] })], {}, cy);

      expect($("h2.govuk-heading-l").first().text()).toContain(cy.pageTitle);
      expect($(".govuk-accordion__section-button").text()).toContain(cy.beforeJudge);
      const headers = $("thead th")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headers).toContain(cy.time);
      expect(headers).toContain(cy.applicant);
      expect(headers).toContain(cy.respondent);
    });
  });

  describe("Accessibility", () => {
    function buildCourtRoomWithSessions(courtRoomName: string, sessionCount: number) {
      return {
        courtRoomName,
        session: Array.from({ length: sessionCount }, () => ({ formattedJudiciaries: "", sittings: [buildSitting()] }))
      };
    }

    it("should link each accordion section to its content when court rooms have several sessions and there are several court houses", () => {
      const { $ } = renderList([
        buildCourtHouse({ courtRoom: [buildCourtRoomWithSessions("Court 1", 2), buildCourtRoomWithSessions("Court 2", 2)] }),
        buildCourtHouse({ courtHouseName: "Second Court" })
      ]);

      expect($(".govuk-accordion")).toHaveLength(2);
      expect($(".govuk-accordion__section-content")).toHaveLength(5);
      assertAccordionSectionsLinked($);
    });

    it("should make the horizontally scrollable section content keyboard focusable", () => {
      const { $ } = renderList([buildCourtHouse()]);

      expect($(".govuk-accordion__section-content").attr("tabindex")).toBe("0");
    });

    it("should give the case search input a visually hidden label", () => {
      const { $ } = renderList([buildCourtHouse()]);

      const label = $('label[for="case-search-input"]');
      expect(label).toHaveLength(1);
      expect(label.hasClass("govuk-visually-hidden")).toBe(true);
      expect(label.text().trim()).toBe(en.searchCases);
    });

    it("should label the case search input in Welsh when the cy locale is used", () => {
      const { $ } = renderList([buildCourtHouse()], {}, cy);

      expect($('label[for="case-search-input"]').text().trim()).toBe(cy.searchCases);
    });
  });
});
