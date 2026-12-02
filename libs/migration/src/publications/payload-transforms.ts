// OG CaTH payloads that passed OG's schema when uploaded but fail AI CaTH's stricter or renamed schema. These run during
// publication migration only; normal uploads still go through the strict schemas unchanged.
export const PAYLOAD_TRANSFORM = {
  COP_COURT_ROOM_NAME: "COP_COURT_ROOM_NAME",
  IAC_SESSION_CHANNEL: "IAC_SESSION_CHANNEL",
  CASE_URN: "CASE_URN",
  MAGS_STANDARD_DATE_OF_BIRTH: "MAGS_STANDARD_DATE_OF_BIRTH",
  MAGS_STANDARD_ORGANISATION_NAME: "MAGS_STANDARD_ORGANISATION_NAME",
  SJP_PRESS_DOCUMENT_VERSION: "SJP_PRESS_DOCUMENT_VERSION",
  SJP_PUBLIC_MINIMISE: "SJP_PUBLIC_MINIMISE",
  MAGS_PUBLIC_ADULT_SESSIONS: "MAGS_PUBLIC_ADULT_SESSIONS",
  VENUE_PLATFORM: "VENUE_PLATFORM",
  SSCS_RESPONDENT: "SSCS_RESPONDENT",
  COA_CIVIL_DAILY_HEARINGS: "COA_CIVIL_DAILY_HEARINGS",
  LONDON_ADMIN_MAIN_HEARINGS: "LONDON_ADMIN_MAIN_HEARINGS",
  TIME_WHITESPACE: "TIME_WHITESPACE",
  DATE_WHITESPACE: "DATE_WHITESPACE"
} as const;

const EACH = "*";
const ROOT_ITEMS: Path = [EACH];
const COURT_ROOMS: Path = ["courtLists", EACH, "courtHouse", "courtRoom", EACH];
const SESSIONS: Path = [...COURT_ROOMS, "session", EACH];
const HEARINGS: Path = [...SESSIONS, "sittings", EACH, "hearing", EACH];
const CASES: Path = [...HEARINGS, "case", EACH];
const CASE_PARTIES: Path = [...CASES, "party", EACH];
const APPLICATION_PARTIES: Path = [...HEARINGS, "application", EACH, "party", EACH];
const HEARING_PARTIES: Path = [...HEARINGS, "party", EACH];
const MAGS_JOB: Path = ["document", "data", "job"];
const UK_DATE = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/;
const LINE_BREAK = /[\r\n\u2028\u2029]/;
const LINE_BREAKS_WITH_SPACING = /\s*[\r\n\u2028\u2029]+\s*/g;
const SJP_PUBLIC_POSTCODE_LENGTH = 2;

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

// OG's common non-strategic schema and SCCO map to these two AI schemas, which share the same root-array `time` field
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

const SIAC_POAC_PAAC_LIST_TYPES = ["SIAC_WEEKLY_HEARING_LIST", "POAC_WEEKLY_HEARING_LIST", "PAAC_WEEKLY_HEARING_LIST"];

const RPT_LIST_TYPES = [
  "RPT_EASTERN_WEEKLY_HEARING_LIST",
  "RPT_LONDON_WEEKLY_HEARING_LIST",
  "RPT_MIDLANDS_WEEKLY_HEARING_LIST",
  "RPT_NORTHERN_WEEKLY_HEARING_LIST",
  "RPT_SOUTHERN_WEEKLY_HEARING_LIST",
  "FTT_RPT_MARKET_RENTS_WEEKLY_HEARING_LIST"
];

const IAC_TRANSFORMS = [
  transform(
    PAYLOAD_TRANSFORM.IAC_SESSION_CHANNEL,
    updateAt(
      SESSIONS,
      addMissing("sessionChannel", () => [])
    )
  )
];

const MAGS_PUBLIC_ADULT_TRANSFORMS = [transform(PAYLOAD_TRANSFORM.MAGS_PUBLIC_ADULT_SESSIONS, wrapMagsPublicAdultArrays)];

const SJP_PRESS_TRANSFORMS = [transform(PAYLOAD_TRANSFORM.SJP_PRESS_DOCUMENT_VERSION, updateAt(["document"], removeKey("version")))];

const SJP_PUBLIC_TRANSFORMS = [
  transform(
    PAYLOAD_TRANSFORM.SJP_PUBLIC_MINIMISE,
    pipe(
      updateAt([...HEARING_PARTIES, "individualDetails"], updateString("individualForenames", firstCharacter)),
      updateAt([...HEARING_PARTIES, "individualDetails", "address"], updateString("postCode", outwardPrefix)),
      updateAt([...HEARING_PARTIES, "organisationDetails", "organisationAddress"], updateString("postCode", outwardPrefix))
    )
  )
];

const PAYLOAD_TRANSFORMS: Readonly<Record<string, readonly PayloadTransform[]>> = {
  COP_DAILY_CAUSE_LIST: [
    transform(
      PAYLOAD_TRANSFORM.COP_COURT_ROOM_NAME,
      updateAt(
        COURT_ROOMS,
        addMissing("courtRoomName", () => "")
      )
    )
  ],
  IAC_DAILY_LIST: IAC_TRANSFORMS,
  IAC_DAILY_LIST_ADDITIONAL_CASES: IAC_TRANSFORMS,
  MAGISTRATES_PUBLIC_LIST: [
    transform(
      PAYLOAD_TRANSFORM.CASE_URN,
      updateAt(
        CASES,
        addMissing("caseUrn", () => "")
      )
    )
  ],
  MAGISTRATES_STANDARD_LIST: [
    transform(
      PAYLOAD_TRANSFORM.CASE_URN,
      updateAt(
        CASES,
        addMissing("caseUrn", () => "")
      )
    ),
    transform(
      PAYLOAD_TRANSFORM.MAGS_STANDARD_DATE_OF_BIRTH,
      pipe(
        updateAt([...CASE_PARTIES, "individualDetails"], updateString("dateOfBirth", ukDateToIso)),
        updateAt([...APPLICATION_PARTIES, "individualDetails"], updateString("dateOfBirth", ukDateToIso))
      )
    ),
    transform(
      PAYLOAD_TRANSFORM.MAGS_STANDARD_ORGANISATION_NAME,
      pipe(
        updateAt([...CASE_PARTIES, "organisationDetails"], updateString("organisationName", singleLine)),
        updateAt([...APPLICATION_PARTIES, "organisationDetails"], updateString("organisationName", singleLine))
      )
    )
  ],
  SJP_PRESS_LIST: SJP_PRESS_TRANSFORMS,
  SJP_DELTA_PRESS_LIST: SJP_PRESS_TRANSFORMS,
  SJP_PUBLIC_LIST: SJP_PUBLIC_TRANSFORMS,
  SJP_DELTA_PUBLIC_LIST: SJP_PUBLIC_TRANSFORMS,
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY: MAGS_PUBLIC_ADULT_TRANSFORMS,
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE: MAGS_PUBLIC_ADULT_TRANSFORMS,
  FTT_TAX_WEEKLY_HEARING_LIST: [venuePlatform(), dateWhitespace([ROOT_ITEMS])],
  FTT_LR_WEEKLY_HEARING_LIST: [venuePlatform(), dateWhitespace([ROOT_ITEMS])],
  ...forListTypes(SSCS_LIST_TYPES, [transform(PAYLOAD_TRANSFORM.SSCS_RESPONDENT, updateAt(ROOT_ITEMS, renameKey("fta/respondent", "respondent")))]),
  COURT_OF_APPEAL_CIVIL_DAILY_CAUSE_LIST: [
    transform(PAYLOAD_TRANSFORM.COA_CIVIL_DAILY_HEARINGS, renameKey("hearingList", "dailyHearings")),
    timeWhitespace([
      ["dailyHearings", EACH],
      ["futureJudgments", EACH]
    ]),
    dateWhitespace([["futureJudgments", EACH]])
  ],
  LONDON_ADMINISTRATIVE_COURT_DAILY_CAUSE_LIST: [
    transform(PAYLOAD_TRANSFORM.LONDON_ADMIN_MAIN_HEARINGS, renameKey("londonAdministrativeCourt", "mainHearings")),
    timeWhitespace([
      ["mainHearings", EACH],
      ["planningCourt", EACH]
    ])
  ],
  AST_DAILY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS], "hearingTime")],
  CIC_WEEKLY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS], "hearingTime"), dateWhitespace([ROOT_ITEMS])],
  GRC_WEEKLY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS], "hearingTime"), dateWhitespace([ROOT_ITEMS])],
  WPAFCC_WEEKLY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS], "hearingTime"), dateWhitespace([ROOT_ITEMS])],
  SEND_DAILY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS])],
  INTERIM_APPLICATIONS_DAILY_CAUSE_LIST: [timeWhitespace([["hearingList", EACH]])],
  UT_T_AND_CC_DAILY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS])],
  UT_LC_DAILY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS])],
  UT_AAC_DAILY_HEARING_LIST: [timeWhitespace([ROOT_ITEMS])],
  ...forListTypes(UT_IAC_JR_LIST_TYPES, [timeWhitespace([ROOT_ITEMS], "hearingTime")]),
  ...forListTypes(RCJ_STANDARD_LIST_TYPES, [timeWhitespace([ROOT_ITEMS])]),
  BUSINESS_AND_PROPERTY_DIVISION_ROLLS_BUILDING_DAILY_CAUSE_LIST: [timeWhitespace(ROLLS_BUILDING_SECTIONS.map((section) => [section, EACH]))],
  CST_WEEKLY_HEARING_LIST: [dateWhitespace([ROOT_ITEMS])],
  PHT_WEEKLY_HEARING_LIST: [dateWhitespace([ROOT_ITEMS])],
  ...forListTypes(SIAC_POAC_PAAC_LIST_TYPES, [dateWhitespace([ROOT_ITEMS])]),
  ...forListTypes(RPT_LIST_TYPES, [dateWhitespace([ROOT_ITEMS])])
};

// Transforms rebuild only the objects they change and hand back the same reference otherwise, so a reference check is
// enough to tell whether one applied
export function applyPayloadTransforms(aiListTypeName: string, payload: unknown): PayloadTransformResult {
  const transforms = Object.hasOwn(PAYLOAD_TRANSFORMS, aiListTypeName) ? PAYLOAD_TRANSFORMS[aiListTypeName] : [];
  return transforms.reduce<PayloadTransformResult>(
    (result, { id, apply }) => {
      const next = apply(result.payload);
      return next === result.payload ? result : { payload: next, applied: [...result.applied, id] };
    },
    { payload, applied: [] }
  );
}

function transform(id: PayloadTransformId, apply: Update): PayloadTransform {
  return { id, apply };
}

function updateAt(path: Path, update: Update): Update {
  return (value) => {
    if (path.length === 0) return update(value);
    const [key, ...rest] = path;
    if (key === EACH) {
      if (!Array.isArray(value)) return value;
      const next = value.map(updateAt(rest, update));
      return next.some((item, index) => item !== value[index]) ? next : value;
    }
    if (!isRecord(value) || !Object.hasOwn(value, key)) return value;
    const child = value[key];
    const updated = updateAt(rest, update)(child);
    return updated === child ? value : { ...value, [key]: updated };
  };
}

function addMissing(key: string, createDefault: () => unknown): Update {
  return (value) => (isRecord(value) && !Object.hasOwn(value, key) ? { ...value, [key]: createDefault() } : value);
}

// OG CaTH held each level as an array; AI CaTH wraps it in an object keyed by the singular name
function wrapMagsPublicAdultArrays(payload: unknown): unknown {
  return pipe(
    updateAt(MAGS_JOB, wrapArray("sessions", "session")),
    updateAt([...MAGS_JOB, "sessions", "session", EACH], wrapArray("blocks", "block")),
    updateAt([...MAGS_JOB, "sessions", "session", EACH, "blocks", "block", EACH], wrapArray("cases", "case"))
  )(payload);
}

function wrapArray(key: string, itemKey: string): Update {
  return (value) => (isRecord(value) && Array.isArray(value[key]) ? { ...value, [key]: { [itemKey]: value[key] } } : value);
}

function removeKey(key: string): Update {
  return (value) => {
    if (!isRecord(value) || !Object.hasOwn(value, key)) return value;
    return Object.fromEntries(Object.entries(value).filter(([entryKey]) => entryKey !== key));
  };
}

function pipe(...updates: Update[]): Update {
  return (value) => updates.reduce((current, update) => update(current), value);
}

function updateString(key: string, update: (text: string) => string): Update {
  return (value) => {
    if (!isRecord(value) || typeof value[key] !== "string") return value;
    const updated = update(value[key]);
    return updated === value[key] ? value : { ...value, [key]: updated };
  };
}

// Counts code points, as Ajv matches `^.?$` with the unicode flag
function firstCharacter(text: string): string {
  return Array.from(text).slice(0, 1).join("");
}

function outwardPrefix(text: string): string {
  return text.slice(0, SJP_PUBLIC_POSTCODE_LENGTH);
}

function ukDateToIso(text: string): string {
  const match = UK_DATE.exec(text);
  if (!match) return text;
  const [, day, month, year] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function singleLine(text: string): string {
  return LINE_BREAK.test(text) ? text.replace(LINE_BREAKS_WITH_SPACING, " ").trim() : text;
}

function venuePlatform(): PayloadTransform {
  return transform(PAYLOAD_TRANSFORM.VENUE_PLATFORM, updateAt(ROOT_ITEMS, renameKey("venue/platform", "venuePlatform")));
}

// A key that already exists under the new name is left alone rather than overwritten
function renameKey(from: string, to: string): Update {
  return (value) => {
    if (!isRecord(value) || !Object.hasOwn(value, from) || Object.hasOwn(value, to)) return value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key === from ? to : key, entry]));
  };
}

function dateWhitespace(paths: Path[], key = "date"): PayloadTransform {
  return transform(
    PAYLOAD_TRANSFORM.DATE_WHITESPACE,
    pipe(
      ...paths.map((path) =>
        updateAt(
          path,
          updateString(key, (text) => text.trim())
        )
      )
    )
  );
}

function forListTypes(listTypeNames: string[], transforms: PayloadTransform[]): Record<string, PayloadTransform[]> {
  return Object.fromEntries(listTypeNames.map((name) => [name, transforms]));
}

// AI CaTH's time pattern still allows trailing whitespace, so only the leading whitespace OG allowed is removed
function timeWhitespace(paths: Path[], key = "time"): PayloadTransform {
  return transform(
    PAYLOAD_TRANSFORM.TIME_WHITESPACE,
    pipe(
      ...paths.map((path) =>
        updateAt(
          path,
          updateString(key, (text) => text.trimStart())
        )
      )
    )
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type PayloadTransformId = (typeof PAYLOAD_TRANSFORM)[keyof typeof PAYLOAD_TRANSFORM];

export interface PayloadTransformResult {
  payload: unknown;
  applied: string[];
}

interface PayloadTransform {
  id: PayloadTransformId;
  apply: Update;
}

type Path = readonly string[];
type Update = (value: unknown) => unknown;
