import { renderCauseListData } from "@hmcts/cop-daily-cause-list";
import { renderFttTaxChamberData } from "@hmcts/ftt-tax-chamber-weekly-hearing-list";
import { extractPublicCases } from "@hmcts/list-types-common";
import { renderMagistratesPublicAdultCourtListData } from "@hmcts/magistrates-public-adult-court-list";
import { describe, expect, it, vi } from "vitest";
import { applyPayloadTransforms } from "./payload-transforms.js";

// Transformed OG CaTH payloads, rendered by AI CaTH's own list pages: a payload that passes the schema but renders
// blank or empty would still be a broken migration
vi.mock("@hmcts/location", () => ({ getLocationById: vi.fn(async () => ({ name: "Test Court", welshName: "Llys Prawf" })) }));

const PUBLICATION_DATE = "2026-12-01T09:00:00Z";
const SITTING_START = "2026-12-01T10:00:00Z";
const SITTING_END = "2026-12-01T11:00:00Z";

describe("transformed OG CaTH payloads, rendered by AI CaTH", () => {
  it("should show the FTT tax list's venue/platform in AI CaTH's venue column", () => {
    // Arrange
    const ogPayload = [
      { date: "01/12/2026", hearingTime: "10am", caseName: "N", caseReferenceNumber: "R1", judges: "J", members: "M", "venue/platform": "Taylor House" }
    ];

    // Act
    const { payload } = applyPayloadTransforms("FTT_TAX_WEEKLY_HEARING_LIST", ogPayload);
    const rendered = renderFttTaxChamberData(payload as never, {
      locale: "en",
      courtName: "Tax Chamber",
      contentDate: new Date("2026-12-01T00:00:00Z"),
      lastReceivedDate: PUBLICATION_DATE,
      listTitle: "FTT tax"
    });

    // Assert
    expect(JSON.stringify(rendered)).toContain('"venuePlatform":"Taylor House"');
  });

  it("should render the magistrates public adult list's cases, not an empty list", async () => {
    // Arrange
    const session = {
      lja: "Test LJA",
      court: "Test Court",
      room: 1,
      sstart: "10:00",
      blocks: [{ bstart: "10:00", cases: [{ caseno: "1234567890", def_name: "Defendant A" }] }]
    };
    const ogPayload = { document: { data: { job: { printdate: "01/12/2026", sessions: [session] } } } };

    // Act
    const { payload } = applyPayloadTransforms("MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY", ogPayload);
    const { listData } = await renderMagistratesPublicAdultCourtListData(payload as never, {
      locationId: "1",
      contentDate: new Date("2026-12-01T00:00:00Z"),
      locale: "en"
    });

    // Assert
    expect(listData).toHaveLength(1);
    expect(listData[0].cases).toEqual([expect.objectContaining({ caseNumber: "1234567890", defendantName: "Defendant A" })]);
  });

  it("should render the COP list when OG CaTH gave a court room no name", async () => {
    // Arrange
    const ogPayload = {
      document: { publicationDate: PUBLICATION_DATE },
      venue: { venueName: "Court of Protection", venueContact: { venueTelephone: "01234 567890", venueEmail: "court@example.com" } },
      courtLists: [
        {
          courtHouse: {
            courtHouseName: "Test Court",
            courtRoom: [
              { session: [{ sittings: [{ sittingStart: SITTING_START, sittingEnd: SITTING_END, hearing: [{ case: [{ caseNumber: "12345678" }] }] }] }] }
            ]
          }
        }
      ]
    };

    // Act
    const { payload } = applyPayloadTransforms("COP_DAILY_CAUSE_LIST", ogPayload);
    const rendered = await renderCauseListData(
      payload as never,
      {
        locationId: "1",
        contentDate: new Date("2026-12-01T00:00:00Z"),
        locale: "en"
      } as never
    );

    // Assert
    expect(JSON.stringify(rendered)).toContain("12345678");
  });

  it("should publish only the SJP public list's forename initial and outward district letters", () => {
    // Arrange
    const ogPayload = {
      document: { publicationDate: PUBLICATION_DATE },
      courtLists: [
        {
          courtHouse: {
            courtHouseName: "Test Court",
            courtRoom: [
              {
                session: [
                  {
                    sittings: [
                      {
                        sittingStart: SITTING_START,
                        hearing: [
                          {
                            party: [
                              {
                                partyRole: "ACCUSED",
                                individualDetails: { individualForenames: "Jonathan", individualSurname: "Smith", address: { postCode: "AB12 3CD" } }
                              }
                            ],
                            offence: [{ offenceTitle: "Offence" }]
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            ]
          }
        }
      ]
    };

    // Act
    const { payload } = applyPayloadTransforms("SJP_PUBLIC_LIST", ogPayload);
    const [publicCase] = extractPublicCases(payload as never);

    // Assert
    expect(publicCase.name).toContain("Smith");
    expect(publicCase.name).not.toContain("Jonathan");
    expect(publicCase.postcode).toBe("AB");
  });
});
