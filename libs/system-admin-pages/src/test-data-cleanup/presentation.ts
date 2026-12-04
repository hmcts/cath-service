import type { TestDataCleanupStatus } from "@hmcts/postgres-prisma";
import { PROVENANCE_LABELS } from "@hmcts/publication";
import { type CleanupCounts, type CleanupCriteria, DATA_TYPES, totalCount } from "@hmcts/test-data-cleanup";
import type { cy } from "./locales/cy.js";
import type { en } from "./locales/en.js";

// Status is always shown as text as well as colour
const STATUS_TAG_CLASSES: Record<TestDataCleanupStatus, string> = {
  PENDING_APPROVAL: "govuk-tag--yellow",
  REJECTED: "govuk-tag--red",
  RUNNING: "govuk-tag--blue",
  COMPLETED: "govuk-tag--green",
  COMPLETED_WITH_ERRORS: "govuk-tag--orange"
};

export function buildCriteriaRows(criteria: CleanupCriteria, content: CleanupContent, locale: string): SummaryRow[] {
  const isAllDataTypes = DATA_TYPES.every((type) => criteria.dataTypes.includes(type));
  const dataTypes = isAllDataTypes ? content.criteria.allDataTypes : criteria.dataTypes.map((type) => content.dataTypes[type]).join(", ");
  const sourceSystems =
    criteria.sourceSystems.length > 0 ? criteria.sourceSystems.map((value) => PROVENANCE_LABELS[value] ?? value).join(", ") : content.criteria.any;

  return [
    row(content.criteria.prefix, criteria.prefix),
    row(content.criteria.dataTypes, dataTypes),
    row(content.criteria.createdFrom, criteria.createdFrom ? formatCalendarDate(criteria.createdFrom, locale) : content.criteria.any),
    row(content.criteria.createdTo, criteria.createdTo ? formatCalendarDate(criteria.createdTo, locale) : content.criteria.any),
    row(content.criteria.sourceSystems, sourceSystems)
  ];
}

// Only data types with matches are listed, followed by the total
export function buildCountRows(counts: CleanupCounts, content: CleanupContent): SummaryRow[] {
  return [
    ...DATA_TYPES.filter((type) => counts[type] > 0).map((type) => row(content.dataTypes[type], counts[type].toString())),
    row(content.counts.total, totalCount(counts).toString())
  ];
}

// One row per data type with a value in any column, so preview, current and deleted counts can be compared side by side
export function buildCountComparisonRows(columns: (CleanupCounts | null)[], content: CleanupContent): TableCell[][] {
  const presentColumns = columns.filter((column): column is CleanupCounts => column !== null);
  const types = DATA_TYPES.filter((type) => presentColumns.some((column) => column[type] > 0));
  return [
    ...types.map((type) => [{ text: content.dataTypes[type] }, ...presentColumns.map((column) => numericCell(column[type]))]),
    [{ text: content.counts.total, classes: "govuk-!-font-weight-bold" }, ...presentColumns.map((column) => numericCell(totalCount(column)))]
  ];
}

export function buildStatusTag(status: TestDataCleanupStatus, content: CleanupContent): { text: string; classes: string } {
  return { text: content.statuses[status], classes: STATUS_TAG_CLASSES[status] };
}

export function formatCalendarDate(value: string, locale: string): string {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(locale === "cy" ? "cy-GB" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  });
}

function row(key: string, value: string): SummaryRow {
  return { key: { text: key }, value: { text: value } };
}

function numericCell(value: number): TableCell {
  return { text: value.toString(), format: "numeric" };
}

export type CleanupContent = typeof en | typeof cy;

export interface SummaryRow {
  key: { text: string };
  value: { text: string };
}

export interface TableCell {
  text: string;
  format?: "numeric";
  classes?: string;
}
