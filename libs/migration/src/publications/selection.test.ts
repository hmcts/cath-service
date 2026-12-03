import { describe, expect, it } from "vitest";
import type { PublicationMigrationOptions } from "./options-validation.js";
import {
  filterPublications,
  findPublication,
  groupByLastReceivedDay,
  isExpired,
  neighbouringDays,
  OG_PAYLOAD_SIZE_UNIT_BYTES,
  payloadSizeToBytes,
  summariseSource,
  toLondonDay
} from "./selection.js";
import type { SourcePublication } from "./source.js";

const NOW = new Date("2026-06-15T12:00:00Z");

function publication(id: string, overrides: Partial<SourcePublication> = {}): SourcePublication {
  return {
    artefactId: id,
    provenance: "SNL",
    contentDate: "2026-06-10T00:00:00Z",
    displayFrom: "2026-06-09T00:00:00Z",
    displayTo: "2026-06-20T00:00:00Z",
    lastReceivedDate: "2026-06-09T10:00:00Z",
    ...overrides
  };
}

function all(overrides: Partial<Extract<PublicationMigrationOptions, { scope: "ALL" }>> = {}): PublicationMigrationOptions {
  return { scope: "ALL", sourceSystems: [], includeExpired: false, ...overrides };
}

function range(dateFrom: string, dateTo: string, overrides: { sourceSystems?: never[] | string[] } = {}): PublicationMigrationOptions {
  return { scope: "DATE_RANGE", dateFrom, dateTo, sourceSystems: [], includeExpired: false, ...overrides } as PublicationMigrationOptions;
}

function ids(publications: SourcePublication[]) {
  return publications.map(({ artefactId }) => artefactId);
}

describe("filterPublications", () => {
  const expired = publication("expired", { displayTo: "2026-06-01T00:00:00Z" });
  const pdda = publication("pdda", { provenance: "PDDA" });
  const other = publication("other", { provenance: "E2E_NEW_SYSTEM" });
  const noProvenance = publication("none", { provenance: undefined });
  const snl = publication("snl");

  it("should select everything not expired for all publications", () => {
    expect(ids(filterPublications([snl, pdda, expired], all(), NOW))).toEqual(["snl", "pdda"]);
  });

  it("should include expired publications when asked", () => {
    expect(ids(filterPublications([snl, expired], all({ includeExpired: true }), NOW))).toEqual(["snl", "expired"]);
  });

  it("should keep a publication with no display-to date", () => {
    expect(ids(filterPublications([publication("open", { displayTo: null })], all(), NOW))).toEqual(["open"]);
  });

  it("should select by source system, with Other matching every system not listed", () => {
    expect(ids(filterPublications([snl, pdda, other, noProvenance], all({ sourceSystems: ["PDDA"] }), NOW))).toEqual(["pdda"]);
    expect(ids(filterPublications([snl, pdda, other, noProvenance], all({ sourceSystems: ["OTHER"] }), NOW))).toEqual(["other", "none"]);
    expect(ids(filterPublications([snl, pdda, other], all({ sourceSystems: ["SNL", "OTHER"] }), NOW))).toEqual(["snl", "other"]);
  });

  it("should select only the chosen court's publications, with the other filters", () => {
    const oxford = publication("oxford", { locationId: "240" });
    const oxfordPdda = publication("oxford-pdda", { locationId: "240", provenance: "PDDA" });
    const reading = publication("reading", { locationId: "2" });
    const court = { locationId: 240, locationName: "Oxford Combined Court Centre", locationWelshName: "Llys Rhydychen" };

    expect(ids(filterPublications([oxford, oxfordPdda, reading], all(court), NOW))).toEqual(["oxford", "oxford-pdda"]);
    expect(ids(filterPublications([oxford, oxfordPdda, reading], all({ ...court, sourceSystems: ["PDDA"] }), NOW))).toEqual(["oxford-pdda"]);
  });

  it.each([
    ["content date inside the range", { contentDate: "2026-05-05T00:00:00Z", displayFrom: null, displayTo: null }, true],
    ["content date on the from boundary", { contentDate: "2026-05-01T00:00:00Z", displayFrom: null, displayTo: null }, true],
    ["content date on the to boundary", { contentDate: "2026-05-31T00:00:00Z", displayFrom: null, displayTo: null }, true],
    ["content date that is 1 June in London", { contentDate: "2026-05-31T23:30:00Z", displayFrom: null, displayTo: null }, false],
    [
      "display period overlapping the start",
      { contentDate: "2026-04-01T00:00:00Z", displayFrom: "2026-04-20T00:00:00Z", displayTo: "2026-05-01T08:00:00Z" },
      true
    ],
    [
      "display period overlapping the end",
      { contentDate: "2026-07-01T00:00:00Z", displayFrom: "2026-05-31T08:00:00Z", displayTo: "2099-01-01T00:00:00Z" },
      true
    ],
    ["display period around the range", { contentDate: "2026-07-01T00:00:00Z", displayFrom: "2026-04-01T00:00:00Z", displayTo: "2099-01-01T00:00:00Z" }, true],
    ["open-ended display period that started before", { contentDate: "2026-07-01T00:00:00Z", displayFrom: "2026-04-01T00:00:00Z", displayTo: null }, true],
    ["display period ending before", { contentDate: "2026-04-01T00:00:00Z", displayFrom: "2026-04-01T00:00:00Z", displayTo: "2026-04-30T12:00:00Z" }, false],
    ["display period starting after", { contentDate: "2026-07-01T00:00:00Z", displayFrom: "2026-06-01T00:00:00Z", displayTo: "2099-01-01T00:00:00Z" }, false],
    ["no dates", { contentDate: undefined, displayFrom: null, displayTo: null }, false]
  ])("should match a date range of May 2026 for %s: %s", (_name, dates, isSelected) => {
    // Arrange
    const candidate = publication("candidate", dates);

    // Act
    const selected = filterPublications([candidate], { ...range("2026-05-01", "2026-05-31"), includeExpired: true } as PublicationMigrationOptions, NOW);

    // Assert
    expect(selected).toHaveLength(isSelected ? 1 : 0);
  });

  it("should combine a date range with source systems", () => {
    // Arrange
    const inRangePdda = publication("pdda-in", { provenance: "PDDA", contentDate: "2026-06-12T00:00:00Z" });
    const inRangeSnl = publication("snl-in", { contentDate: "2026-06-12T00:00:00Z" });
    const outOfRangePdda = publication("pdda-out", { provenance: "PDDA", contentDate: "2026-07-12T00:00:00Z", displayFrom: "2026-07-12T00:00:00Z" });

    // Act
    const selected = filterPublications([inRangePdda, inRangeSnl, outOfRangePdda], range("2026-06-11", "2026-06-13", { sourceSystems: ["PDDA"] }), NOW);

    // Assert
    expect(ids(selected)).toEqual(["pdda-in"]);
  });

  it("should select an individual publication by ID alone, even when expired", () => {
    expect(ids(filterPublications([snl, expired], { scope: "INDIVIDUAL", artefactId: "EXPIRED" }, NOW))).toEqual(["expired"]);
    expect(filterPublications([snl], { scope: "INDIVIDUAL", artefactId: "missing" }, NOW)).toEqual([]);
  });
});

describe("findPublication", () => {
  it("should match the artefact ID in any case", () => {
    expect(findPublication([publication("ABC-1")], "abc-1")?.artefactId).toBe("ABC-1");
    expect(findPublication([publication("ABC-1")], "abc-2")).toBeUndefined();
  });
});

describe("isExpired", () => {
  it("should be expired once the display-to date has passed", () => {
    expect(isExpired(publication("a", { displayTo: "2026-06-15T11:59:59Z" }), NOW)).toBe(true);
    expect(isExpired(publication("a", { displayTo: "2026-06-15T12:00:01Z" }), NOW)).toBe(false);
    expect(isExpired(publication("a", { displayTo: "not a date" }), NOW)).toBe(false);
  });
});

describe("groupByLastReceivedDay", () => {
  it("should keep an artefact received at 23:30 UTC on a BST evening under its UTC day, not the next London day", () => {
    const days = groupByLastReceivedDay([publication("late", { lastReceivedDate: "2026-06-01T23:30:00Z" })]);
    expect(days.map(([day]) => day)).toEqual(["2026-06-01"]);
  });

  it("should group by UTC day in day order, with unreadable dates under an empty day", () => {
    // Arrange
    const late = publication("late", { lastReceivedDate: "2026-06-10T23:30:00Z" });
    const early = publication("early", { lastReceivedDate: "2026-06-09T01:00:00Z" });
    const sameDay = publication("same", { lastReceivedDate: "2026-06-10T00:00:00Z" });
    const unknown = publication("unknown", { lastReceivedDate: undefined });

    // Act
    const days = groupByLastReceivedDay([late, early, sameDay, unknown]);

    // Assert
    expect(days.map(([day, publications]) => [day, ids(publications)])).toEqual([
      ["", ["unknown"]],
      ["2026-06-09", ["early"]],
      ["2026-06-10", ["late", "same"]]
    ]);
  });
});

describe("summariseSource", () => {
  it("should count artefacts, flat files, payload size and each provenance", () => {
    // Arrange
    const publications = [
      publication("a", { isFlatFile: true, payloadSize: 1.5 }),
      publication("b", { provenance: "PDDA", payloadSize: 2 }),
      publication("c", { provenance: undefined, payloadSize: null })
    ];

    // Act & Assert
    expect(summariseSource(publications)).toEqual({ artefacts: 3, flatFiles: 1, payloadKb: 3.5, byProvenance: { SNL: 1, PDDA: 1, OTHER: 1 } });
  });
});

describe("toLondonDay", () => {
  it("should give the London calendar day", () => {
    expect(toLondonDay("2026-06-30T23:30:00Z")).toBe("2026-07-01");
    expect(toLondonDay("2026-12-31T23:30:00Z")).toBe("2026-12-31");
    expect(toLondonDay(null)).toBeUndefined();
    expect(toLondonDay("nope")).toBeUndefined();
  });
});

describe("neighbouringDays", () => {
  it.each([
    ["2026-06-01", { from: "2026-05-31", to: "2026-06-02" }],
    ["2026-01-01", { from: "2025-12-31", to: "2026-01-02" }],
    ["2028-03-01", { from: "2028-02-29", to: "2028-03-02" }],
    // The clocks change in London on 29 March 2026; UTC days are unaffected
    ["2026-03-29", { from: "2026-03-28", to: "2026-03-30" }]
  ])("should give the day either side of %s", (day, expected) => {
    expect(neighbouringDays(day)).toEqual(expected);
  });
});

describe("payloadSizeToBytes", () => {
  it("should read OG CaTH's payload size as kilobytes, rounded to whole bytes", () => {
    expect(OG_PAYLOAD_SIZE_UNIT_BYTES).toBe(1024);
    expect(payloadSizeToBytes(1.5)).toBe(1536);
    expect(payloadSizeToBytes(0.0004)).toBe(0);
  });
});
