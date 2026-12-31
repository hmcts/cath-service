import Papa from "papaparse";
import type { en } from "../locales/en.js";
import type { FailureRecord } from "./run-queries.js";

// A subscription failure's source ID is "<search type>:<search value>", because subscriptions are matched on that key
// in both systems. The reason labels belong to the area; the forward migration's are the defaults.
export function toFailureRow(failure: FailureRecord, t: MigrationLocale, reasonLabels: Record<string, string> = t.failureReasons): FailureRow {
  const isSubscription = failure.recordType === "SUBSCRIPTION";
  const separator = failure.sourceId.indexOf(":");
  const hasSearchType = isSubscription && separator > 0;

  return {
    ogUserId: failure.parentSourceId ?? failure.sourceId,
    recordType: t.recordTypes[failure.recordType as keyof MigrationLocale["recordTypes"]] ?? failure.recordType,
    searchType: hasSearchType ? failure.sourceId.slice(0, separator) : "",
    searchValue: toSearchValue(failure, hasSearchType, separator),
    reason: reasonLabels[failure.reason] ?? failure.reason,
    detail: failure.detail ?? ""
  };
}

export function buildFailureCsv(failures: FailureRecord[], t: MigrationLocale, labels: CsvLabels = defaultCsvLabels(t)): string {
  const headings = { ...t.csvHeadings, ogUserId: labels.userIdHeading };
  const rows = failures.map((failure) => {
    const row = toFailureRow(failure, t, labels.failureReasons);
    return [row.ogUserId, row.recordType, row.searchType, row.searchValue, row.reason, row.detail];
  });

  return Papa.unparse(
    { fields: [headings.ogUserId, headings.recordType, headings.searchType, headings.searchValue, headings.reason, headings.detail], data: rows },
    { escapeFormulae: true }
  );
}

// A subscription failure's value follows its search type; any other failure under a user carries its own source ID
function toSearchValue(failure: FailureRecord, hasSearchType: boolean, separator: number): string {
  if (hasSearchType) return failure.sourceId.slice(separator + 1);
  return failure.parentSourceId ? failure.sourceId : "";
}

function defaultCsvLabels(t: MigrationLocale): CsvLabels {
  return { failureReasons: t.failureReasons, userIdHeading: t.csvHeadings.ogUserId };
}

export type MigrationLocale = typeof en;

interface CsvLabels {
  failureReasons: Record<string, string>;
  userIdHeading: string;
}

export interface FailureRow {
  // The source system's user ID: OG CaTH's for the forward migration, AI CaTH's for the reverse one
  ogUserId: string;
  recordType: string;
  searchType: string;
  searchValue: string;
  reason: string;
  detail: string;
}
