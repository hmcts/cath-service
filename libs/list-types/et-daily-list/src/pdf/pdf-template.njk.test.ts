import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const TEMPLATE = "pdf-template.njk";
const COURT_ADDRESS = ".court-section .address";

type CheerioApi = ReturnType<typeof render>["$"];

interface CourtHouseAddress {
  line?: string[];
  town?: string;
  county?: string;
  postCode?: string;
}

function buildCourtHouse({
  courtHouseName = "Main Tribunal",
  courtHouseAddress = { line: ["1 Tribunal Street"], postCode: "SW1A 1AA" } as CourtHouseAddress,
  courtRoom = [] as unknown[]
} = {}) {
  return { courtHouse: { courtHouseName, courtHouseAddress, courtRoom } };
}

function baseData(locale: typeof en | typeof cy = en) {
  return {
    t: locale,
    pdfStyles: "",
    dataSource: "Test Source",
    header: {
      regionName: "London Central",
      addressLines: ["1 Venue Street", "VN1 1AA"],
      contentDate: "13 July 2026",
      lastUpdated: "13 July 2026 at 9:00am"
    },
    openJustice: {
      venueName: "London Central Employment Tribunal",
      email: "test@example.com",
      phone: "0300 123 4567"
    }
  };
}

function renderPdf(courtLists: unknown[] = [], overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, { ...baseData(locale), ...overrides, listData: { courtLists } });
}

// The address block joins its entries with <br>, so split on the tag rather than
// reading the collapsed text, which would run the lines together.
function addressEntries($: CheerioApi, selector: string) {
  return ($(selector).html() ?? "")
    .split("<br>")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([__dirname]);
});

describe("et-daily-list pdf-template", () => {
  describe("Court house address", () => {
    it("should render the full address in order as one block", () => {
      const { $ } = renderPdf([
        buildCourtHouse({ courtHouseAddress: { line: ["1 Tribunal Street", "Building B"], town: "London", county: "Greater London", postCode: "SW1A 1AA" } })
      ]);

      expect($(".court-section h2").text()).toContain("Main Tribunal");
      expect($(COURT_ADDRESS)).toHaveLength(1);
      expect(addressEntries($, COURT_ADDRESS)).toEqual(["1 Tribunal Street", "Building B", "London", "Greater London", "SW1A 1AA"]);
      expect($(`${COURT_ADDRESS} br`)).toHaveLength(4);
    });

    it("should end at the county with no trailing break when no postcode is supplied", () => {
      const { $ } = renderPdf([buildCourtHouse({ courtHouseAddress: { line: ["1 Tribunal Street"], town: "London", county: "Greater London" } })]);

      expect(addressEntries($, COURT_ADDRESS)).toEqual(["1 Tribunal Street", "London", "Greater London"]);
      expect($(`${COURT_ADDRESS} br`)).toHaveLength(2);
      expect($(COURT_ADDRESS).html()?.trim().endsWith("<br>")).toBe(false);
    });

    it("should end at the town with no trailing break when no county or postcode is supplied", () => {
      const { $ } = renderPdf([buildCourtHouse({ courtHouseAddress: { line: ["1 Tribunal Street"], town: "London" } })]);

      expect(addressEntries($, COURT_ADDRESS)).toEqual(["1 Tribunal Street", "London"]);
      expect($(`${COURT_ADDRESS} br`)).toHaveLength(1);
      expect($(COURT_ADDRESS).html()?.trim().endsWith("<br>")).toBe(false);
    });

    it("should end at the last line with no trailing break when only address lines are supplied", () => {
      const { $ } = renderPdf([buildCourtHouse({ courtHouseAddress: { line: ["1 Tribunal Street", "Building B"] } })]);

      expect(addressEntries($, COURT_ADDRESS)).toEqual(["1 Tribunal Street", "Building B"]);
      expect($(`${COURT_ADDRESS} br`)).toHaveLength(1);
      expect($(COURT_ADDRESS).html()?.trim().endsWith("<br>")).toBe(false);
    });

    it("should skip empty address parts", () => {
      const { $ } = renderPdf([buildCourtHouse({ courtHouseAddress: { line: ["", "Valid Line", ""], postCode: "AB1 2CD" } })]);

      expect(addressEntries($, COURT_ADDRESS)).toEqual(["Valid Line", "AB1 2CD"]);
      expect($(`${COURT_ADDRESS} br`)).toHaveLength(1);
    });

    it("should render the heading but no address block when every address part is empty", () => {
      const { $ } = renderPdf([buildCourtHouse({ courtHouseAddress: { line: ["", ""], town: "", county: "", postCode: "" } })]);

      expect($(".court-section h2").text()).toContain("Main Tribunal");
      expect($(COURT_ADDRESS)).toHaveLength(0);
    });

    it("should not render the address block when the court house has no address", () => {
      const { $ } = renderPdf([{ courtHouse: { courtHouseName: "Main Tribunal", courtRoom: [] } }]);

      expect($(".court-section h2").text()).toContain("Main Tribunal");
      expect($(COURT_ADDRESS)).toHaveLength(0);
    });

    it("should escape HTML in address values", () => {
      const { $ } = renderPdf([buildCourtHouse({ courtHouseAddress: { line: ["<b>Court</b> & Co"], postCode: "E1 1AA" } })]);

      expect($(`${COURT_ADDRESS} b`)).toHaveLength(0);
      expect($(COURT_ADDRESS).text()).toContain("<b>Court</b> & Co");
    });

    it("should render the Welsh venue label and the address when the cy locale is used", () => {
      const { $ } = renderPdf([buildCourtHouse({ courtHouseAddress: { line: ["1 Tribunal Street"], town: "London", postCode: "SW1A 1AA" } })], {}, cy);

      expect($(".court-section h2").text()).toContain(cy.venue);
      expect(addressEntries($, COURT_ADDRESS)).toEqual(["1 Tribunal Street", "London", "SW1A 1AA"]);
      expect($(`${COURT_ADDRESS} br`)).toHaveLength(2);
    });
  });
});
