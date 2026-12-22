import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { etDailyListCy as cy, etDailyListEn as en } from "@hmcts/et-daily-list";
import { assertAccordionSectionsLinked, createTestEnvironment, render } from "@hmcts/test-support";
import type { CheerioAPI } from "cheerio";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "et-daily-list.njk";

const FULL_ADDRESS = {
  line: ["1 Tribunal Street", "Building B"],
  town: "London",
  county: "Greater London",
  postCode: "SW1A 1AA"
};

interface CaseOverrides {
  caseNumber?: string;
  applicant?: string;
  respondent?: string;
  caseSequenceIndicator?: string;
}

function buildCase(overrides: CaseOverrides = {}) {
  return {
    caseNumber: "1234567/2026",
    applicant: "Claimant A",
    respondent: "Respondent B",
    ...overrides
  };
}

function buildSitting({
  time = "10:00am",
  durationAsHours = 1,
  durationAsMinutes = 0,
  caseHearingChannel = "In person",
  hearing
}: {
  time?: string;
  durationAsHours?: number;
  durationAsMinutes?: number;
  caseHearingChannel?: string;
  hearing?: unknown[];
} = {}) {
  return {
    time,
    durationAsHours,
    durationAsMinutes,
    caseHearingChannel,
    hearing: hearing ?? [{ hearingType: "Preliminary Hearing", case: [buildCase()] }]
  };
}

function buildCourtRoom({ courtRoomName = "Court 1", sittings }: { courtRoomName?: string; sittings?: unknown[] } = {}) {
  return {
    courtRoomName,
    session: [{ sittings: sittings ?? [buildSitting()] }]
  };
}

function buildCourtHouse({
  courtHouseName = "Test Tribunal",
  courtHouseAddress = { line: ["Test Address"], postCode: "TC1 1AA" } as Record<string, unknown>,
  courtRoom = [buildCourtRoom()]
}: {
  courtHouseName?: string;
  courtHouseAddress?: Record<string, unknown>;
  courtRoom?: unknown[];
} = {}) {
  return { courtHouse: { courtHouseName, courtHouseAddress, courtRoom } };
}

function baseData(locale: typeof en | typeof cy = en) {
  return {
    t: locale,
    en,
    cy,
    header: {
      regionName: "London Central",
      addressLines: ["123 Venue Street", "Test City", "TC1 1AA"],
      contentDate: "13 July 2026",
      lastUpdated: "13 July 2026 at 9:00am"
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

describe("et-daily-list template", () => {
  it("should exist", () => {
    expect(existsSync(path.join(__dirname, TEMPLATE))).toBe(true);
  });

  it("should have the same keys in the English and Welsh locales", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
  });

  describe("Court house details", () => {
    it("should render the court house name and full address as one block", () => {
      const { $ } = renderList([buildCourtHouse({ courtHouseName: "Main Tribunal", courtHouseAddress: FULL_ADDRESS, courtRoom: [] })]);

      const block = courtHouseBlock($);
      expect(block.find("h2.govuk-heading-l").text()).toContain(en.venue);
      expect(block.find("h2.govuk-heading-l").text()).toContain("Main Tribunal");
      expect(block.find("p.govuk-body")).toHaveLength(1);
      expect(courtHouseAddressParts($)).toEqual(["1 Tribunal Street", "Building B", "London", "Greater London", "SW1A 1AA"]);
      expect(block.find("p.govuk-body br")).toHaveLength(4);
    });

    it("should end the address at the county with no trailing break when only a town and county are supplied", () => {
      const { $ } = renderList([buildCourtHouse({ courtHouseAddress: { town: "Leeds", county: "West Yorkshire" }, courtRoom: [] })]);

      const address = courtHouseBlock($).find("p.govuk-body");
      expect(address).toHaveLength(1);
      expect(courtHouseAddressParts($)).toEqual(["Leeds", "West Yorkshire"]);
      expect(address.find("br")).toHaveLength(1);
      expect(address.html()?.trim().endsWith("<br>")).toBe(false);
    });

    it("should render the address lines, town and postcode when no county is supplied", () => {
      const { $ } = renderList([buildCourtHouse({ courtHouseAddress: { line: ["2 Branch Road"], town: "Manchester", postCode: "M1 1AA" }, courtRoom: [] })]);

      expect(courtHouseBlock($).find("p.govuk-body")).toHaveLength(1);
      expect(courtHouseAddressParts($)).toEqual(["2 Branch Road", "Manchester", "M1 1AA"]);
      expect(courtHouseBlock($).find("p.govuk-body br")).toHaveLength(2);
    });

    it("should skip empty address parts", () => {
      const { $ } = renderList([buildCourtHouse({ courtHouseAddress: { line: ["", "Valid Line", ""], postCode: "AB1 2CD" }, courtRoom: [] })]);

      expect(courtHouseAddressParts($)).toEqual(["Valid Line", "AB1 2CD"]);
      expect(courtHouseBlock($).find("p.govuk-body br")).toHaveLength(1);
    });

    it("should render the heading but no address paragraph when every address part is empty", () => {
      const { $ } = renderList([
        buildCourtHouse({
          courtHouseName: "Empty Address Tribunal",
          courtHouseAddress: { line: ["", ""], town: "", county: "", postCode: "" },
          courtRoom: []
        })
      ]);

      expect(courtHouseBlock($).find("h2.govuk-heading-l").text()).toContain("Empty Address Tribunal");
      expect(courtHouseBlock($).find("p.govuk-body")).toHaveLength(0);
    });

    it("should render the heading but no address paragraph when the address is missing", () => {
      const { $ } = renderList([{ courtHouse: { courtHouseName: "No Address Tribunal", courtRoom: [] } }]);

      expect(courtHouseBlock($).find("h2.govuk-heading-l").text()).toContain("No Address Tribunal");
      expect(courtHouseBlock($).find("p.govuk-body")).toHaveLength(0);
    });

    it("should escape HTML in address values", () => {
      const { $ } = renderList([buildCourtHouse({ courtHouseAddress: { line: ["<b>Court</b> & Co"], postCode: "E1 1AA" }, courtRoom: [] })]);

      const address = courtHouseBlock($).find("p.govuk-body");
      expect(address.find("b")).toHaveLength(0);
      expect(address.text()).toContain("<b>Court</b> & Co");
    });

    it("should render the Welsh venue label and the address as one block when the cy locale is used", () => {
      const { $ } = renderList([buildCourtHouse({ courtHouseName: "Main Tribunal", courtHouseAddress: FULL_ADDRESS, courtRoom: [] })], {}, cy);

      const block = courtHouseBlock($);
      expect(block.find("h2.govuk-heading-l").text()).toContain(cy.venue);
      expect(block.find("p.govuk-body")).toHaveLength(1);
      expect(block.find("p.govuk-body br")).toHaveLength(4);
    });

    it("should render one address block per court house", () => {
      const { $ } = renderList([
        buildCourtHouse({ courtHouseName: "First Tribunal", courtHouseAddress: { line: ["1 First Street"], postCode: "F1 1AA" }, courtRoom: [] }),
        buildCourtHouse({ courtHouseName: "Second Tribunal", courtHouseAddress: { line: ["2 Second Street"], postCode: "S2 2BB" }, courtRoom: [] })
      ]);

      const blocks = courtHouseBlock($);
      expect(blocks).toHaveLength(2);
      blocks.each((_, block) => {
        expect($(block).find("p.govuk-body")).toHaveLength(1);
        expect($(block).find("p.govuk-body br")).toHaveLength(1);
      });
      expect(blocks.eq(0).find("p.govuk-body").text()).toContain("1 First Street");
      expect(blocks.eq(1).find("p.govuk-body").text()).toContain("2 Second Street");
    });
  });

  describe("Accessibility", () => {
    it("should link each accordion section to its content when there are several court rooms and court houses", () => {
      const { $ } = renderList([
        buildCourtHouse({ courtRoom: [buildCourtRoom({ courtRoomName: "Court 1" }), buildCourtRoom({ courtRoomName: "Court 2" })] }),
        buildCourtHouse({ courtHouseName: "Second Tribunal" })
      ]);

      expect($(".govuk-accordion")).toHaveLength(2);
      expect($(".govuk-accordion__section-content")).toHaveLength(3);
      assertAccordionSectionsLinked($);
    });

    it("should not make section content focusable when it does not scroll", () => {
      const { $ } = renderList([buildCourtHouse()]);

      expect($(".govuk-accordion__section-content").attr("tabindex")).toBeUndefined();
    });
  });
});
