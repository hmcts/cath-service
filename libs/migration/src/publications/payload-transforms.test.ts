import { listTypeData, validateListTypeJson } from "@hmcts/list-types-common";
import { describe, expect, it } from "vitest";
import { applyPayloadTransforms, PAYLOAD_TRANSFORM } from "./payload-transforms.js";

const LIST_TYPES = listTypeData.map((listType, index) => ({ id: index + 1, name: listType.name, friendlyName: listType.englishFriendlyName }));
const PUBLICATION_DATE = "2026-12-01T09:00:00Z";
const SITTING_START = "2026-12-01T10:00:00Z";
const SITTING_END = "2026-12-01T11:00:00Z";
const DATE = "01/12/2026";
const TIME = "10am";
const COURT_ROOM: PayloadPath = ["courtLists", 0, "courtHouse", "courtRoom", 0];
const SESSION: PayloadPath = [...COURT_ROOM, "session", 0];
const HEARING: PayloadPath = [...SESSION, "sittings", 0, "hearing", 0];
const CASE: PayloadPath = [...HEARING, "case", 0];

const SSCS_LIST_TYPES = [
  "SSCS_MIDLANDS_DAILY_HEARING_LIST",
  "SSCS_SOUTH_EAST_DAILY_HEARING_LIST",
  "SSCS_WALES_AND_SOUTH_WEST_DAILY_HEARING_LIST",
  "SSCS_SCOTLAND_DAILY_HEARING_LIST",
  "SSCS_NORTH_EAST_DAILY_HEARING_LIST",
  "SSCS_NORTH_WEST_DAILY_HEARING_LIST",
  "SSCS_LONDON_DAILY_HEARING_LIST"
];

const UT_IAC_JR_LIST_TYPES = [
  "UT_IAC_JR_LONDON_DAILY_HEARING_LIST",
  "UT_IAC_JR_LEEDS_DAILY_HEARING_LIST",
  "UT_IAC_JR_MANCHESTER_DAILY_HEARING_LIST",
  "UT_IAC_JR_BIRMINGHAM_DAILY_HEARING_LIST",
  "UT_IAC_JR_CARDIFF_DAILY_HEARING_LIST"
];

const RCJ_STANDARD_LIST_TYPES = [
  "CIVIL_COURTS_RCJ_DAILY_CAUSE_LIST",
  "COUNTY_COURT_LONDON_CIVIL_DAILY_CAUSE_LIST",
  "COURT_OF_APPEAL_CRIMINAL_DAILY_CAUSE_LIST",
  "FAMILY_DIVISION_HIGH_COURT_DAILY_CAUSE_LIST",
  "KINGS_BENCH_DIVISION_DAILY_CAUSE_LIST",
  "KINGS_BENCH_MASTERS_DAILY_CAUSE_LIST",
  "MAYOR_AND_CITY_CIVIL_DAILY_CAUSE_LIST",
  "SENIOR_COURTS_COSTS_OFFICE_DAILY_CAUSE_LIST",
  "BIRMINGHAM_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
  "LEEDS_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
  "BRISTOL_AND_CARDIFF_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST",
  "MANCHESTER_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST"
];

const ROLLS_BUILDING_SECTIONS = [
  "appealList",
  "businessList",
  "commercialCourt",
  "financialList",
  "insolvency&CompaniesCourt",
  "ip&EnterpriseCourt",
  "intellectualPropertyList",
  "londonCircuitCommercialCourt",
  "patentsCourt",
  "property,Trusts&ProbateList",
  "technology&ConstructionCourt",
  "admiraltyCourt",
  "companiesWindingUp",
  "competitionList",
  "pensionsList",
  "revenueList"
];

const RPT_LIST_TYPES = [
  "RPT_EASTERN_WEEKLY_HEARING_LIST",
  "RPT_LONDON_WEEKLY_HEARING_LIST",
  "RPT_MIDLANDS_WEEKLY_HEARING_LIST",
  "RPT_NORTHERN_WEEKLY_HEARING_LIST",
  "RPT_SOUTHERN_WEEKLY_HEARING_LIST",
  "FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST"
];

const TIME_WHITESPACE_CASES: TransformCase[] = [
  { listTypeName: "AST_DAILY_HEARING_LIST", build: (time) => [astRow({ hearingTime: time })] },
  { listTypeName: "CIC_WEEKLY_HEARING_LIST", build: (time) => [cicRow({ hearingTime: time })] },
  { listTypeName: "GRC_WEEKLY_HEARING_LIST", build: (time) => [grcRow({ hearingTime: time })] },
  { listTypeName: "WPAFCC_WEEKLY_HEARING_LIST", build: (time) => [wpafccRow({ hearingTime: time })] },
  { listTypeName: "SEND_DAILY_HEARING_LIST", build: (time) => [sendRow({ time })] },
  { listTypeName: "INTERIM_APPLICATIONS_DAILY_CAUSE_LIST", build: (time) => interimPayload({ time }) },
  { listTypeName: "UT_T_AND_CC_DAILY_HEARING_LIST", build: (time) => [utTaxAndChanceryRow({ time })] },
  { listTypeName: "UT_LC_DAILY_HEARING_LIST", build: (time) => [utLandsRow({ time })] },
  { listTypeName: "UT_AAC_DAILY_HEARING_LIST", build: (time) => [utAdministrativeAppealsRow({ time })] },
  ...UT_IAC_JR_LIST_TYPES.map((listTypeName) => ({ listTypeName, build: (time: string) => [utIacJrRow({ hearingTime: time })] })),
  ...RCJ_STANDARD_LIST_TYPES.map((listTypeName) => ({ listTypeName, build: (time: string) => [standardHearingRow({ time })] })),
  { listTypeName: "COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", build: (time) => courtOfAppealCivilPayload({ dailyTime: time }) },
  { listTypeName: "COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", build: (time) => courtOfAppealCivilPayload({ futureTime: time }) },
  { listTypeName: "LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", build: (time) => londonAdministrativePayload({ planningTime: time }) },
  { listTypeName: "LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", build: (time) => londonAdministrativePayload({ mainTime: time }) },
  ...ROLLS_BUILDING_SECTIONS.map((section) => ({
    listTypeName: "BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST",
    build: (time: string) => rollsBuildingPayload(section, time)
  }))
];

const DATE_WHITESPACE_CASES: TransformCase[] = [
  { listTypeName: "CIC_WEEKLY_HEARING_LIST", build: (date) => [cicRow({ date })] },
  { listTypeName: "CST_WEEKLY_HEARING_LIST", build: (date) => [weeklyHearingLengthRow({ date })] },
  { listTypeName: "PHT_WEEKLY_HEARING_LIST", build: (date) => [weeklyHearingLengthRow({ date })] },
  { listTypeName: "GRC_WEEKLY_HEARING_LIST", build: (date) => [grcRow({ date })] },
  { listTypeName: "WPAFCC_WEEKLY_HEARING_LIST", build: (date) => [wpafccRow({ date })] },
  ...["SIAC_WEEKLY_HEARING_LIST", "POAC_WEEKLY_HEARING_LIST", "PAAC_WEEKLY_HEARING_LIST"].map((listTypeName) => ({
    listTypeName,
    build: (date: string) => [siacRow({ date })]
  })),
  { listTypeName: "FTT_LR_WEEKLY_HEARING_LIST", build: (date) => [fttLandRegistrationRow({ date })] },
  { listTypeName: "FTT_TAX_WEEKLY_HEARING_LIST", build: (date) => [fttTaxRow({ date })] },
  ...RPT_LIST_TYPES.map((listTypeName) => ({ listTypeName, build: (date: string) => [rptRow({ date })] })),
  { listTypeName: "COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", build: (date) => courtOfAppealCivilPayload({ futureDate: date }) }
];

describe("applyPayloadTransforms", () => {
  describe("COP_COURT_ROOM_NAME", () => {
    it("should add an empty courtRoomName where a court room has none", async () => {
      // Arrange
      const payload = withoutKey(copPayload(), COURT_ROOM, "courtRoomName");

      // Act
      const result = applyPayloadTransforms("COP_DAILY_CAUSE_LIST", payload);

      // Assert
      expect(await isValid("COP_DAILY_CAUSE_LIST", payload)).toBe(false);
      expect(await isValid("COP_DAILY_CAUSE_LIST", result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.COP_COURT_ROOM_NAME]);
      expect(valueAt(result.payload, COURT_ROOM).courtRoomName).toBe("");
    });
  });

  describe("IAC_SESSION_CHANNEL", () => {
    it.each(["IAC_DAILY_LIST", "IAC_DAILY_LIST_ADDITIONAL_CASES"])("should add an empty sessionChannel where a %s session has none", async (listTypeName) => {
      // Arrange
      const payload = withoutKey(iacPayload(), SESSION, "sessionChannel");

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(false);
      expect(await isValid(listTypeName, result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.IAC_SESSION_CHANNEL]);
      expect(valueAt(result.payload, SESSION).sessionChannel).toEqual([]);
    });
  });

  describe("CASE_URN", () => {
    it.each(["MAGISTRATES_PUBLIC_LIST", "MAGISTRATES_STANDARD_LIST"])("should add an empty caseUrn where a %s case has none", async (listTypeName) => {
      // Arrange
      const payload = withoutKey(magistratesPayload(), CASE, "caseUrn");

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(false);
      expect(await isValid(listTypeName, result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.CASE_URN]);
      expect(valueAt(result.payload, HEARING).case[0].caseUrn).toBe("");
    });
  });

  describe("MAGS_STANDARD_DATE_OF_BIRTH", () => {
    it("should rewrite dd/mm/yyyy dates of birth on case and application parties as yyyy-mm-dd", async () => {
      // Arrange
      const payload = magistratesPayload({ dateOfBirth: "05/03/1990" });

      // Act
      const result = applyPayloadTransforms("MAGISTRATES_STANDARD_LIST", payload);

      // Assert
      expect(await isValid("MAGISTRATES_STANDARD_LIST", payload)).toBe(false);
      expect(await isValid("MAGISTRATES_STANDARD_LIST", result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.MAGS_STANDARD_DATE_OF_BIRTH]);
      expect(valueAt(result.payload, HEARING).case[0].party[0].individualDetails.dateOfBirth).toBe("1990-03-05");
      expect(valueAt(result.payload, HEARING).application[0].party[0].individualDetails.dateOfBirth).toBe("1990-03-05");
    });
  });

  describe("MAGS_STANDARD_ORGANISATION_NAME", () => {
    it("should collapse a multi-line organisationName to one trimmed line", async () => {
      // Arrange
      const payload = magistratesPayload({ organisationName: "  Acme Trading\r\n  Limited \n" });

      // Act
      const result = applyPayloadTransforms("MAGISTRATES_STANDARD_LIST", payload);

      // Assert
      expect(await isValid("MAGISTRATES_STANDARD_LIST", payload)).toBe(false);
      expect(await isValid("MAGISTRATES_STANDARD_LIST", result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.MAGS_STANDARD_ORGANISATION_NAME]);
      expect(valueAt(result.payload, HEARING).case[0].party[1].organisationDetails.organisationName).toBe("Acme Trading Limited");
      expect(valueAt(result.payload, HEARING).application[0].party[1].organisationDetails.organisationName).toBe("Acme Trading Limited");
    });

    it("should list every transform that applied, in registry order", () => {
      // Arrange
      const payload = withoutKey(magistratesPayload({ dateOfBirth: "05/03/1990", organisationName: "Acme\nLimited" }), CASE, "caseUrn");

      // Act
      const result = applyPayloadTransforms("MAGISTRATES_STANDARD_LIST", payload);

      // Assert
      expect(result.applied).toEqual([
        PAYLOAD_TRANSFORM.CASE_URN,
        PAYLOAD_TRANSFORM.MAGS_STANDARD_DATE_OF_BIRTH,
        PAYLOAD_TRANSFORM.MAGS_STANDARD_ORGANISATION_NAME
      ]);
    });
  });

  describe("SJP_PRESS_DOCUMENT_VERSION", () => {
    it.each(["SJP_PRESS_LIST", "SJP_DELTA_PRESS_LIST"])("should delete document.version from a %s payload", async (listTypeName) => {
      // Arrange
      const payload = sjpPressPayload({ version: "<b>1.0</b>" });

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(false);
      expect(await isValid(listTypeName, result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.SJP_PRESS_DOCUMENT_VERSION]);
      expect(valueAt(result.payload, ["document"])).not.toHaveProperty("version");
    });
  });

  describe("SJP_PUBLIC_MINIMISE", () => {
    it.each(["SJP_PUBLIC_LIST", "SJP_DELTA_PUBLIC_LIST"])(
      "should keep only the first forename character and the first two postcode characters on a %s payload",
      async (listTypeName) => {
        // Arrange
        const payload = sjpPublicPayload({ forenames: "Jane Mary", postCode: "A1 2BC", organisationPostCode: "AB12 3CD" });

        // Act
        const result = applyPayloadTransforms(listTypeName, payload);

        // Assert
        expect(await isValid(listTypeName, payload)).toBe(false);
        expect(await isValid(listTypeName, result.payload)).toBe(true);
        expect(result.applied).toEqual([PAYLOAD_TRANSFORM.SJP_PUBLIC_MINIMISE]);
        const [individual, organisation] = valueAt(result.payload, HEARING).party;
        expect(individual.individualDetails.individualForenames).toBe("J");
        expect(individual.individualDetails.address.postCode).toBe("A1");
        expect(organisation.organisationDetails.organisationAddress.postCode).toBe("AB");
      }
    );
  });

  describe("MAGS_PUBLIC_ADULT_SESSIONS", () => {
    it.each(["MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY", "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE"])(
      "should wrap the %s sessions, blocks and cases arrays in objects",
      async (listTypeName) => {
        // Arrange
        const payload = { document: { data: { job: { printdate: DATE, sessions: [magsPublicAdultSession()] } } } };

        // Act
        const result = applyPayloadTransforms(listTypeName, payload);

        // Assert
        expect(await isValid(listTypeName, payload)).toBe(false);
        expect(await isValid(listTypeName, result.payload)).toBe(true);
        expect(result.applied).toEqual([PAYLOAD_TRANSFORM.MAGS_PUBLIC_ADULT_SESSIONS]);
        expect(result.payload).toEqual({
          document: {
            data: {
              job: {
                printdate: DATE,
                sessions: {
                  session: [{ ...magsPublicAdultSessionFields(), blocks: { block: [{ bstart: "10:00", cases: { case: [magsPublicAdultCase()] } }] } }]
                }
              }
            }
          }
        });
      }
    );
  });

  describe("VENUE_PLATFORM", () => {
    it.each([
      { listTypeName: "FTT_TAX_WEEKLY_HEARING_LIST", row: fttTaxRow() },
      { listTypeName: "FTT_LR_WEEKLY_HEARING_LIST", row: fttLandRegistrationRow() }
    ])("should rename venue/platform to venuePlatform on $listTypeName", async ({ listTypeName, row }) => {
      // Arrange
      const payload = [renameField(row, "venuePlatform", "venue/platform")];

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(false);
      expect(await isValid(listTypeName, result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.VENUE_PLATFORM]);
      expect(result.payload).toEqual([row]);
    });
  });

  describe("SSCS_RESPONDENT", () => {
    it.each(SSCS_LIST_TYPES)("should rename fta/respondent to respondent on %s", async (listTypeName) => {
      // Arrange
      const payload = [renameField(sscsRow(), "respondent", "fta/respondent")];

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(false);
      expect(await isValid(listTypeName, result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.SSCS_RESPONDENT]);
      expect(result.payload).toEqual([sscsRow()]);
    });
  });

  describe("COA_CIVIL_DAILY_HEARINGS", () => {
    it("should rename the root hearingList to dailyHearings", async () => {
      // Arrange
      const payload = renameField(courtOfAppealCivilPayload(), "dailyHearings", "hearingList");

      // Act
      const result = applyPayloadTransforms("COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", payload);

      // Assert
      expect(await isValid("COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", payload)).toBe(false);
      expect(await isValid("COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.COA_CIVIL_DAILY_HEARINGS]);
      expect(result.payload).toEqual(courtOfAppealCivilPayload());
    });
  });

  describe("LONDON_ADMIN_MAIN_HEARINGS", () => {
    it("should rename the root londonAdministrativeCourt to mainHearings", async () => {
      // Arrange
      const payload = renameField(londonAdministrativePayload(), "mainHearings", "londonAdministrativeCourt");

      // Act
      const result = applyPayloadTransforms("LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", payload);

      // Assert
      expect(await isValid("LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", payload)).toBe(false);
      expect(await isValid("LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.LONDON_ADMIN_MAIN_HEARINGS]);
      expect(result.payload).toEqual(londonAdministrativePayload());
    });

    it("should rename and then trim the time on the renamed list", () => {
      // Arrange
      const payload = renameField(londonAdministrativePayload({ mainTime: ` ${TIME}` }), "mainHearings", "londonAdministrativeCourt");

      // Act
      const result = applyPayloadTransforms("LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", payload);

      // Assert
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.LONDON_ADMIN_MAIN_HEARINGS, PAYLOAD_TRANSFORM.TIME_WHITESPACE]);
      expect(result.payload).toEqual(londonAdministrativePayload());
    });
  });

  describe("TIME_WHITESPACE", () => {
    it.each(TIME_WHITESPACE_CASES)("should strip leading whitespace from a $listTypeName time", async ({ listTypeName, build }) => {
      // Arrange
      const payload = build(` \t${TIME} `);

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(false);
      expect(await isValid(listTypeName, result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.TIME_WHITESPACE]);
      expect(result.payload).toEqual(build(`${TIME} `));
    });
  });

  describe("DATE_WHITESPACE", () => {
    it.each(DATE_WHITESPACE_CASES)("should strip leading and trailing whitespace from a $listTypeName date", async ({ listTypeName, build }) => {
      // Arrange
      const payload = build(` ${DATE}\n`);

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(false);
      expect(await isValid(listTypeName, result.payload)).toBe(true);
      expect(result.applied).toEqual([PAYLOAD_TRANSFORM.DATE_WHITESPACE]);
      expect(result.payload).toEqual(build(DATE));
    });
  });

  describe("purity and no-ops", () => {
    it("should not mutate the input payload", () => {
      // Arrange
      const payload = withoutKey(magistratesPayload({ dateOfBirth: "05/03/1990", organisationName: "Acme\nLimited" }), CASE, "caseUrn");
      const original = structuredClone(payload);

      // Act
      const result = applyPayloadTransforms("MAGISTRATES_STANDARD_LIST", payload);

      // Assert
      expect(result.payload).not.toBe(payload);
      expect(payload).toEqual(original);
    });

    it.each([
      { listTypeName: "COP_DAILY_CAUSE_LIST", build: () => copPayload() },
      { listTypeName: "IAC_DAILY_LIST", build: () => iacPayload() },
      { listTypeName: "MAGISTRATES_STANDARD_LIST", build: () => magistratesPayload() },
      { listTypeName: "SJP_PRESS_LIST", build: () => sjpPressPayload() },
      { listTypeName: "SJP_PUBLIC_LIST", build: () => sjpPublicPayload() },
      { listTypeName: "FTT_TAX_WEEKLY_HEARING_LIST", build: () => [fttTaxRow()] },
      { listTypeName: "SSCS_LONDON_DAILY_HEARING_LIST", build: () => [sscsRow()] },
      { listTypeName: "COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST", build: () => courtOfAppealCivilPayload() },
      { listTypeName: "LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST", build: () => londonAdministrativePayload() },
      { listTypeName: "BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST", build: () => rollsBuildingPayload("appealList", TIME) },
      {
        listTypeName: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY",
        build: () => ({ document: { data: { job: { printdate: DATE, sessions: { session: [] } } } } })
      }
    ])("should leave an already-valid $listTypeName payload as the same reference", async ({ listTypeName, build }) => {
      // Arrange
      const payload = build();

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(await isValid(listTypeName, payload)).toBe(true);
      expect(result.payload).toBe(payload);
      expect(result.applied).toEqual([]);
    });

    it.each([
      { listTypeName: "COP_DAILY_CAUSE_LIST", payload: { courtLists: { courtHouse: "not an array" } } },
      { listTypeName: "IAC_DAILY_LIST", payload: "not json object" },
      { listTypeName: "MAGISTRATES_STANDARD_LIST", payload: null },
      { listTypeName: "SSCS_LONDON_DAILY_HEARING_LIST", payload: [null, 7, ["fta/respondent"]] },
      { listTypeName: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY", payload: { document: { data: { job: { sessions: "none" } } } } },
      { listTypeName: "AST_DAILY_HEARING_LIST", payload: [{ hearingTime: 1000 }] }
    ])("should leave a $listTypeName payload of an unexpected shape unchanged", ({ listTypeName, payload }) => {
      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(result.payload).toBe(payload);
      expect(result.applied).toEqual([]);
    });

    it("should not overwrite a field that already exists under the new name", () => {
      // Arrange
      const payload = [{ ...sscsRow(), "fta/respondent": "Other" }];

      // Act
      const result = applyPayloadTransforms("SSCS_LONDON_DAILY_HEARING_LIST", payload);

      // Assert
      expect(result.payload).toBe(payload);
      expect(result.applied).toEqual([]);
    });

    it("should leave a date of birth that is not dd/mm/yyyy unchanged", () => {
      // Arrange
      const payload = magistratesPayload({ dateOfBirth: "March 1990" });

      // Act
      const result = applyPayloadTransforms("MAGISTRATES_STANDARD_LIST", payload);

      // Assert
      expect(result.payload).toBe(payload);
      expect(result.applied).toEqual([]);
    });

    it.each(["CIVIL_DAILY_CAUSE_LIST", "NOT_A_LIST_TYPE", "constructor", "__proto__"])("should return the same payload reference for %s", (listTypeName) => {
      // Arrange
      const payload = { courtLists: [] };

      // Act
      const result = applyPayloadTransforms(listTypeName, payload);

      // Assert
      expect(result.payload).toBe(payload);
      expect(result.applied).toEqual([]);
    });
  });
});

async function isValid(listTypeName: string, payload: unknown): Promise<boolean> {
  const listType = LIST_TYPES.find((candidate) => candidate.name === listTypeName);
  if (!listType) throw new Error(`Unknown list type ${listTypeName}`);
  const result = await validateListTypeJson(String(listType.id), payload, LIST_TYPES);
  return result.isValid;
}

function copPayload() {
  return {
    document: { publicationDate: PUBLICATION_DATE },
    venue: { venueName: "Court of Protection", venueContact: { venueTelephone: "01234 567890", venueEmail: "court@example.com" } },
    courtLists: courtLists({
      courtRoom: { courtRoomName: "Room 1" },
      sitting: { sittingEnd: SITTING_END },
      hearing: { case: [{ caseNumber: "12345678" }] }
    })
  };
}

function iacPayload() {
  return {
    document: { publicationDate: PUBLICATION_DATE },
    venue: { venueName: "Taylor House" },
    courtLists: courtLists({
      courtList: { courtListName: "Bail List" },
      courtRoom: { courtRoomName: "Room 1" },
      session: { sessionChannel: ["Video"] },
      sitting: { sittingEnd: SITTING_END },
      hearing: { case: [{ caseNumber: "HU/12345/2026" }] }
    })
  };
}

function magistratesPayload({ dateOfBirth = "1990-03-05", organisationName = "Acme Trading Limited" } = {}) {
  const parties = () => [{ individualDetails: { dateOfBirth } }, { organisationDetails: { organisationName } }];
  return {
    document: { publicationDate: PUBLICATION_DATE },
    venue: { venueAddress: { line: [], postCode: "AB1 2CD" } },
    courtLists: courtLists({
      courtRoom: { courtRoomName: "Courtroom 1" },
      hearing: {
        case: [{ caseUrn: "01AB2345678", party: parties() }],
        application: [{ applicationReference: "APP1", party: parties() }]
      }
    })
  };
}

function sjpPressPayload({ version }: { version?: string } = {}) {
  return {
    document: { publicationDate: PUBLICATION_DATE, ...(version === undefined ? {} : { version }) },
    courtLists: courtLists({
      hearing: {
        case: [{ caseUrn: "01AB2345678" }],
        party: [{ partyRole: "ACCUSED" }],
        offence: [{ offenceTitle: "Offence", reportingRestriction: false }]
      }
    })
  };
}

function sjpPublicPayload({ forenames = "J", postCode = "A1", organisationPostCode = "AB" } = {}) {
  return {
    document: { publicationDate: PUBLICATION_DATE },
    courtLists: courtLists({
      hearing: {
        party: [
          { partyRole: "ACCUSED", individualDetails: { individualForenames: forenames, address: { postCode } } },
          { partyRole: "ACCUSED", organisationDetails: { organisationName: "Acme", organisationAddress: { postCode: organisationPostCode } } }
        ],
        offence: [{ offenceTitle: "Offence" }]
      }
    })
  };
}

// The shared courtLists → courtHouse → courtRoom → session → sittings → hearing tree; each level takes the fields its
// schema adds
function courtLists({ courtList = {}, courtRoom = {}, session = {}, sitting = {}, hearing = {} }: CourtListLevels) {
  return [
    {
      ...courtList,
      courtHouse: {
        courtHouseName: "Test Court",
        courtRoom: [{ ...courtRoom, session: [{ ...session, sittings: [{ sittingStart: SITTING_START, ...sitting, hearing: [hearing] }] }] }]
      }
    }
  ];
}

function magsPublicAdultSessionFields() {
  return { lja: "Test LJA", court: "Test Court", room: 1, sstart: "10:00" };
}

function magsPublicAdultCase() {
  return { caseno: "1234567890", def_name: "Defendant A" };
}

function magsPublicAdultSession() {
  return { ...magsPublicAdultSessionFields(), blocks: [{ bstart: "10:00", cases: [magsPublicAdultCase()] }] };
}

function astRow(overrides = {}) {
  return { appellant: "A", appealReferenceNumber: "R1", caseType: "T", hearingType: "H", hearingTime: TIME, additionalInformation: "", ...overrides };
}

function cicRow(overrides = {}) {
  return {
    date: DATE,
    hearingTime: TIME,
    caseReferenceNumber: "R1",
    caseName: "N",
    "venue/platform": "V",
    judges: "J",
    members: "M",
    additionalInformation: "",
    ...overrides
  };
}

function grcRow(overrides = {}) {
  return {
    date: DATE,
    hearingTime: TIME,
    caseReferenceNumber: "R1",
    caseName: "N",
    judges: "J",
    members: "M",
    modeOfHearing: "Video",
    venue: "V",
    additionalInformation: "",
    ...overrides
  };
}

function wpafccRow(overrides = {}) {
  return {
    date: DATE,
    hearingTime: TIME,
    caseReferenceNumber: "R1",
    caseName: "N",
    panel: "P",
    modeOfHearing: "Video",
    venue: "V",
    additionalInformation: "",
    ...overrides
  };
}

function sendRow(overrides = {}) {
  return { time: TIME, caseReferenceNumber: "R1", respondent: "R", hearingType: "H", venue: "V", timeEstimate: "1 hour", ...overrides };
}

function interimPayload({ time = TIME } = {}) {
  return {
    hearingList: [{ judge: "J", time, venue: "V", type: "T", caseNumber: "C1", caseName: "N", additionalInformation: "" }],
    openJusticeStatementDetails: [{ nameToBeDisplayed: "Judge", email: "judge@example.com" }]
  };
}

function utTaxAndChanceryRow(overrides = {}) {
  return {
    time: TIME,
    caseReferenceNumber: "R1",
    caseName: "N",
    judges: "J",
    members: "M",
    hearingType: "H",
    venue: "V",
    additionalInformation: "",
    ...overrides
  };
}

function utLandsRow(overrides = {}) {
  return { ...utTaxAndChanceryRow(), modeOfHearing: "Video", ...overrides };
}

function utAdministrativeAppealsRow(overrides = {}) {
  return {
    time: TIME,
    appellant: "A",
    caseReferenceNumber: "R1",
    judges: "J",
    members: "M",
    modeOfHearing: "Video",
    venue: "V",
    additionalInformation: "",
    ...overrides
  };
}

function utIacJrRow(overrides = {}) {
  return {
    venue: "V",
    judges: "J",
    hearingTime: TIME,
    caseReferenceNumber: "JR/1/2026",
    caseTitle: "T",
    hearingType: "H",
    additionalInformation: "",
    ...overrides
  };
}

function standardHearingRow(overrides = {}) {
  return { venue: "V", judge: "J", time: TIME, caseNumber: "C1", caseDetails: "D", hearingType: "H", ...overrides };
}

function courtOfAppealCivilPayload({ dailyTime = TIME, futureTime = TIME, futureDate = DATE } = {}) {
  return {
    dailyHearings: [standardHearingRow({ time: dailyTime })],
    futureJudgments: [{ date: futureDate, ...standardHearingRow({ time: futureTime }) }]
  };
}

function londonAdministrativePayload({ mainTime = TIME, planningTime = TIME } = {}) {
  return { mainHearings: [standardHearingRow({ time: mainTime })], planningCourt: [standardHearingRow({ time: planningTime })] };
}

function rollsBuildingPayload(sectionWithHearing: string, time: string) {
  const row = { judge: "J", time, venue: "V", type: "T", caseNumber: "C1", caseName: "N", additionalInformation: "" };
  return Object.fromEntries(ROLLS_BUILDING_SECTIONS.map((section) => [section, section === sectionWithHearing ? [row] : []]));
}

function weeklyHearingLengthRow(overrides = {}) {
  return { date: DATE, caseName: "N", hearingLength: "1 hour", hearingType: "H", venue: "V", additionalInformation: "", ...overrides };
}

function siacRow(overrides = {}) {
  return {
    date: DATE,
    time: TIME,
    appellant: "A",
    caseReferenceNumber: "R1",
    hearingType: "H",
    courtroom: "1",
    additionalInformation: "",
    ...overrides
  };
}

function fttLandRegistrationRow(overrides = {}) {
  return { date: DATE, hearingTime: TIME, caseName: "N", caseReferenceNumber: "R1", judge: "J", venuePlatform: "V", ...overrides };
}

function fttTaxRow(overrides = {}) {
  return { date: DATE, hearingTime: TIME, caseName: "N", caseReferenceNumber: "R1", judges: "J", members: "M", venuePlatform: "V", ...overrides };
}

function rptRow(overrides = {}) {
  return {
    date: DATE,
    time: TIME,
    venue: "V",
    caseType: "T",
    caseReferenceNumber: "R1",
    judges: "J",
    members: "M",
    hearingMethod: "Video",
    additionalInformation: "",
    ...overrides
  };
}

function sscsRow() {
  return {
    venue: "V",
    appealReferenceNumber: "R1",
    hearingType: "H",
    appellant: "A",
    courtroom: "1",
    hearingTime: TIME,
    tribunal: "T",
    respondent: "DWP",
    additionalInformation: ""
  };
}

function renameField(value: Record<string, unknown>, from: string, to: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key === from ? to : key, entry]));
}

function withoutKey(payload: unknown, path: PayloadPath, key: string): unknown {
  const copy = structuredClone(payload);
  delete valueAt(copy, path)[key];
  return copy;
}

function valueAt(payload: unknown, path: PayloadPath): any {
  return path.reduce<any>((node, step) => node[step], payload);
}

type PayloadPath = readonly (string | number)[];

interface TransformCase {
  listTypeName: string;
  build: (value: string) => unknown;
}

interface CourtListLevels {
  courtList?: Record<string, unknown>;
  courtRoom?: Record<string, unknown>;
  session?: Record<string, unknown>;
  sitting?: Record<string, unknown>;
  hearing?: Record<string, unknown>;
}
