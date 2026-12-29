import { readTextBody, sendOutboundRequest } from "@hmcts/outbound-http";
import { isOgPublicationUploadConfigured, type OgPublicationUploadResult, uploadOgPublication } from "@hmcts/pip-api-client";

// TEMPORARY: publishes OG CaTH's own integration test data to OG CaTH (staging only), so a publications dry run can
// show whether AI CaTH accepts current OG CaTH payloads unchanged. Remove once that is confirmed.
const ENABLED_VARIABLE = "MIGRATION_OG_TEST_UPLOAD_ENABLED";
const TEST_DATA_URL = "https://raw.githubusercontent.com/hmcts/pip-data-management/master/src/integrationTest/resources/data/";
// Aldershot Justice Centre, by its OG CaTH (P&I) location ID, which MANUAL_UPLOAD takes as it is
export const OG_TEST_UPLOAD_COURT_ID = "138";
const PROVENANCE = "MANUAL_UPLOAD";
const DISPLAY_DAYS = 30;
const CONCURRENCY = 3;
const MAX_FILE_BYTES = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

// The main file of each strategic list type's folder. Not uploaded: SSCS_DAILY_LIST (deprecated, so OG CaTH refuses
// it), the Invalid and WithNewLines variants, regex-testing and non-strategic. PCOL, Mental health tribunal, Traffic
// virtual courts, Business and property, Circuit commercial and the High Court civil and family lists have no test
// data, and the migration leaves their JSON out anyway, as AI CaTH has no page for them.
export const OG_TEST_PUBLICATIONS: readonly OgTestPublication[] = [
  { listType: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST", file: "civil-and-family-cause-list/civilAndFamilyDailyCauseList.json" },
  { listType: "CIVIL_DAILY_CAUSE_LIST", file: "civil-daily-cause-list/civilDailyCauseList.json" },
  { listType: "COP_DAILY_CAUSE_LIST", file: "cop-daily-cause-list/copDailyCauseList.json" },
  { listType: "CROWN_ADVANCE_PDDA_LIST", file: "crown-advance-pdda-list/crownAdvancePddaList.json" },
  { listType: "CROWN_DAILY_PDDA_LIST", file: "crown-daily-pdda-list/crownDailyPddaList.json" },
  { listType: "CROWN_FIRM_PDDA_LIST", file: "crown-firm-pdda-list/crownFirmPddaList.json" },
  { listType: "ET_DAILY_LIST", file: "et-daily-list/etDailyList.json" },
  { listType: "ET_FORTNIGHTLY_PRESS_LIST", file: "et-fortnightly-press-list/etFortnightlyPressList.json" },
  { listType: "FAMILY_DAILY_CAUSE_LIST", file: "family-daily-cause-list/familyDailyCauseList.json" },
  { listType: "IAC_DAILY_LIST", file: "iac-daily-list/iacDailyList.json" },
  { listType: "IAC_DAILY_LIST_ADDITIONAL_CASES", file: "iac-daily-list/iacDailyList.json" },
  { listType: "MAGISTRATES_ADULT_COURT_LIST_DAILY", file: "magistrates-adult-court-list/magistratesAdultCourtList.json" },
  { listType: "MAGISTRATES_ADULT_COURT_LIST_FUTURE", file: "magistrates-adult-court-list/magistratesAdultCourtList.json" },
  { listType: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_DAILY", file: "magistrates-public-adult-court-list/magistratesPublicAdultCourtList.json" },
  { listType: "MAGISTRATES_PUBLIC_ADULT_COURT_LIST_FUTURE", file: "magistrates-public-adult-court-list/magistratesPublicAdultCourtList.json" },
  { listType: "MAGISTRATES_PUBLIC_LIST", file: "magistrates-public-list/magistratesPublicList.json" },
  { listType: "MAGISTRATES_STANDARD_LIST", file: "magistrates-standard-list/magistratesStandardList.json" },
  { listType: "SJP_PRESS_LIST", file: "sjp-press-list/sjpPressList.json" },
  { listType: "SJP_DELTA_PRESS_LIST", file: "sjp-press-list/sjpPressList.json" },
  { listType: "SJP_PUBLIC_LIST", file: "sjp-public-list/sjpPublicList.json" },
  { listType: "SJP_DELTA_PUBLIC_LIST", file: "sjp-public-list/sjpPublicList.json" }
];

// Off unless explicitly enabled, and only where OG CaTH uploads are configured, so it can never run by accident
export function isOgTestUploadEnabled(): boolean {
  return process.env[ENABLED_VARIABLE]?.trim().toLowerCase() === "true" && isOgPublicationUploadConfigured();
}

// Each list type is published for today, displayed for 30 days. Publishing again the same day supersedes the
// earlier upload in OG CaTH, so repeated uploads do not pile up.
export async function uploadOgTestPublications(now = new Date()): Promise<OgTestUploadResult[]> {
  const dates = {
    contentDate: `${londonDay(now)}T00:00:00`,
    displayFrom: londonDateTime(now),
    displayTo: londonDateTime(new Date(now.getTime() + DISPLAY_DAYS * DAY_MS))
  };
  const files = new Map<string, Promise<FileResult>>();
  const fetchOnce = (file: string) => {
    if (!files.has(file)) files.set(file, fetchTestFile(file));
    return files.get(file) as Promise<FileResult>;
  };

  const results: OgTestUploadResult[] = [];
  for (let start = 0; start < OG_TEST_PUBLICATIONS.length; start += CONCURRENCY) {
    const batch = OG_TEST_PUBLICATIONS.slice(start, start + CONCURRENCY);
    results.push(...(await Promise.all(batch.map((publication) => uploadOne(publication, fetchOnce, dates)))));
  }
  return results;
}

async function uploadOne(
  publication: OgTestPublication,
  fetchOnce: (file: string) => Promise<FileResult>,
  dates: { contentDate: string; displayFrom: string; displayTo: string }
): Promise<OgTestUploadResult> {
  const base = { listType: publication.listType, file: publication.file };
  const file = await fetchOnce(publication.file);
  if (file.kind === "failed") return { ...base, outcome: "FETCH_FAILED", detail: file.detail };

  const result = await uploadOgPublication({
    provenance: PROVENANCE,
    type: "LIST",
    listType: publication.listType,
    courtId: OG_TEST_UPLOAD_COURT_ID,
    language: "ENGLISH",
    ...dates,
    payload: file.payload
  });
  return { ...base, ...toOutcome(result) };
}

async function fetchTestFile(file: string): Promise<FileResult> {
  const result = await sendOutboundRequest(`${TEST_DATA_URL}${file}`, { method: "GET", headers: { Accept: "application/json, text/plain" } });
  if (result.kind !== "response") return { kind: "failed", detail: result.kind };
  if (!result.response.ok) {
    await result.response.body?.cancel().catch(() => undefined);
    return { kind: "failed", detail: `HTTP ${result.status}` };
  }
  const body = await readTextBody(result.response, MAX_FILE_BYTES);
  if (body.kind !== "text") return { kind: "failed", detail: body.kind };
  try {
    JSON.parse(body.body);
  } catch {
    return { kind: "failed", detail: "not valid JSON" };
  }
  return { kind: "fetched", payload: body.body };
}

function toOutcome(result: OgPublicationUploadResult): Pick<OgTestUploadResult, "outcome" | "artefactId" | "status" | "detail"> {
  switch (result.kind) {
    case "uploaded":
      return { outcome: "UPLOADED", artefactId: result.artefactId };
    case "rejected":
      return { outcome: "REJECTED", status: result.status, detail: result.detail };
    default:
      return { outcome: "UNAVAILABLE", detail: result.kind };
  }
}

function londonParts(date: Date): Record<string, string> {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  return Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, value]));
}

function londonDay(date: Date): string {
  const part = londonParts(date);
  return `${part.year}-${part.month}-${part.day}`;
}

function londonDateTime(date: Date): string {
  const part = londonParts(date);
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}`;
}

type FileResult = { kind: "fetched"; payload: string } | { kind: "failed"; detail: string };

export type OgTestUploadOutcome = "UPLOADED" | "REJECTED" | "FETCH_FAILED" | "UNAVAILABLE";

export interface OgTestPublication {
  listType: string;
  file: string;
}

export interface OgTestUploadResult {
  listType: string;
  file: string;
  outcome: OgTestUploadOutcome;
  artefactId?: string;
  status?: number;
  detail?: string;
}
