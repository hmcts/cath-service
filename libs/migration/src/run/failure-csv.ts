import Papa from "papaparse";
import type { en } from "../locales/en.js";
import type { FailureRecord } from "./run-queries.js";

// A subscription failure's source ID is "<search type>:<search value>"; OG CaTH subscriptions have no ID of their own
export function toFailureRow(failure: FailureRecord, t: MigrationLocale): FailureRow {
  const isSubscription = failure.recordType === "SUBSCRIPTION";
  const separator = failure.sourceId.indexOf(":");
  const hasSearchType = isSubscription && separator > 0;

  return {
    ogUserId: failure.parentSourceId ?? failure.sourceId,
    recordType: t.recordTypes[failure.recordType as keyof MigrationLocale["recordTypes"]] ?? failure.recordType,
    searchType: hasSearchType ? failure.sourceId.slice(0, separator) : "",
    searchValue: hasSearchType ? failure.sourceId.slice(separator + 1) : failure.parentSourceId ? failure.sourceId : "",
    reason: t.failureReasons[failure.reason as keyof MigrationLocale["failureReasons"]] ?? failure.reason,
    detail: failure.detail ?? ""
  };
}

export function buildFailureCsv(failures: FailureRecord[], t: MigrationLocale): string {
  const headings = t.csvHeadings;
  const rows = failures.map((failure) => {
    const row = toFailureRow(failure, t);
    return [row.ogUserId, row.recordType, row.searchType, row.searchValue, row.reason, row.detail];
  });

  return Papa.unparse(
    { fields: [headings.ogUserId, headings.recordType, headings.searchType, headings.searchValue, headings.reason, headings.detail], data: rows },
    { escapeFormulae: true }
  );
}

export type MigrationLocale = typeof en;

export interface FailureRow {
  ogUserId: string;
  recordType: string;
  searchType: string;
  searchValue: string;
  reason: string;
  detail: string;
}
