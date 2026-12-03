// OG CaTH payloads that passed the schema OG CaTH had when they were uploaded but fail its current one, which AI CaTH's
// schemas match. These run during publication migration only; normal uploads still go through the schemas unchanged.
export const PAYLOAD_TRANSFORM = {
  COP_COURT_ROOM_NAME: "COP_COURT_ROOM_NAME",
  IAC_SESSION_CHANNEL: "IAC_SESSION_CHANNEL",
  CASE_URN: "CASE_URN",
  MAGS_STANDARD_DATE_OF_BIRTH: "MAGS_STANDARD_DATE_OF_BIRTH",
  SJP_PRESS_DOCUMENT_VERSION: "SJP_PRESS_DOCUMENT_VERSION",
  SJP_PUBLIC_MINIMISE: "SJP_PUBLIC_MINIMISE",
  MAGS_PUBLIC_ADULT_SESSIONS: "MAGS_PUBLIC_ADULT_SESSIONS"
} as const;

const EACH = "*";
const COURT_ROOMS: Path = ["courtLists", EACH, "courtHouse", "courtRoom", EACH];
const SESSIONS: Path = [...COURT_ROOMS, "session", EACH];
const HEARINGS: Path = [...SESSIONS, "sittings", EACH, "hearing", EACH];
const CASES: Path = [...HEARINGS, "case", EACH];
const CASE_PARTIES: Path = [...CASES, "party", EACH];
const APPLICATION_PARTIES: Path = [...HEARINGS, "application", EACH, "party", EACH];
const HEARING_PARTIES: Path = [...HEARINGS, "party", EACH];
const MAGS_JOB: Path = ["document", "data", "job"];
const UK_DATE = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/;
const SJP_PUBLIC_POSTCODE_LENGTH = 2;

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
    )
  ],
  SJP_PRESS_LIST: SJP_PRESS_TRANSFORMS,
  SJP_DELTA_PRESS_LIST: SJP_PRESS_TRANSFORMS,
  SJP_PUBLIC_LIST: SJP_PUBLIC_TRANSFORMS,
  SJP_DELTA_PUBLIC_LIST: SJP_PUBLIC_TRANSFORMS,
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY: MAGS_PUBLIC_ADULT_TRANSFORMS,
  MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE: MAGS_PUBLIC_ADULT_TRANSFORMS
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
