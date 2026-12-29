import type { MigrationLocale } from "./failure-csv.js";
import { type MigrationArea, runPagePath } from "./migration-area.js";
import { RUN_TRIGGER } from "./run-lifecycle.js";
import type { ActiveRun, MigrationRunRecord } from "./run-queries.js";
import type { FailureSectionReport, RunView } from "./run-report.js";
import { toAreaRunView } from "./run-report.js";

const ATTENTION_STATUSES = ["FAILED", "COMPLETED_WITH_ERRORS"];

// View models shared by every area's page and run page, so their controllers stay thin

export function toHistoryRow(area: MigrationArea, run: MigrationRunRecord, m: MigrationLocale): HistoryRow {
  const view = toAreaRunView(area, run, m);
  const [users, subscriptions] = view.tallies;
  return {
    ...view,
    usersCounts: toCountLines(users, view.isDryRun, m),
    subscriptionsCounts: toCountLines(subscriptions, view.isDryRun, m),
    href: runPagePath(area.code, view.runId) ?? "",
    linkLabel: m.history.labels.viewRunLabel(view.startedAt)
  };
}

// Links to the active run whichever area it belongs to, when that area has a run page
export function toActiveRunView(activeRun: ActiveRun | null, m: MigrationLocale): ActiveRunView | undefined {
  if (!activeRun) return undefined;
  const runPage = runPagePath(activeRun.area, activeRun.runId);
  const startedAt = m.formatDateTime(activeRun.startedAt);
  // A scheduled run has no person behind it, so it is described by its trigger rather than a (null) email
  const text =
    activeRun.triggerType === RUN_TRIGGER.SCHEDULED
      ? m.alreadyRunningScheduled(activeRun.area, startedAt)
      : m.alreadyRunning(activeRun.area, activeRun.startedByEmail ?? "", startedAt);
  return { text, href: runPage };
}

// #1483 Decision 3: the page alerts on the latest run when it failed or completed with errors
export function toLatestRunBanner(area: MigrationArea, run: MigrationRunRecord | undefined, m: MigrationLocale): LatestRunBanner | undefined {
  if (!run || !ATTENTION_STATUSES.includes(run.status)) return undefined;
  const view = toAreaRunView(area, run, m);
  return {
    title: m.history.latestRunProblem,
    text: [m.history.latestRunFailed(view.startedAt, view.statusTag.text), view.reasonText].filter(Boolean).join(" "),
    href: runPagePath(area.code, run.runId) ?? ""
  };
}

// The section ID is the page links' fragment, so the browser lands on the section the admin paged
export function toFailureSectionView(section: FailureSectionReport, { runHref, m }: SectionLinks): FailureSectionView {
  const labels = m.runPage;
  const id = `failures-${section.reason.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const reasonQuery = `reason=${encodeURIComponent(section.reason)}`;
  const pageHref = (target: number) => `${runHref}?${reasonQuery}&page=${target}#${id}`;

  return {
    id,
    reason: section.reason,
    label: section.label,
    summary: labels.sectionSummary(section.total),
    caption: labels.sectionCaption(section.label),
    isExpanded: section.isExpanded,
    hasDetail: section.hasDetail,
    rows: section.rows,
    csvHref: `${runHref}/failures?${reasonQuery}`,
    csvHiddenText: labels.downloadSectionCsvHidden(section.label),
    pagination:
      section.totalPages > 1
        ? {
            landmarkLabel: labels.sectionPaginationLabel(section.label),
            previous: section.page > 1 ? { href: pageHref(section.page - 1), labelText: labels.paginationLabels.previous } : undefined,
            next: section.page < section.totalPages ? { href: pageHref(section.page + 1), labelText: labels.paginationLabels.next } : undefined,
            items: Array.from({ length: section.totalPages }, (_, index) => ({
              number: index + 1,
              href: pageHref(index + 1),
              current: index + 1 === section.page
            }))
          }
        : undefined
  };
}

function toCountLines(tally: { migrated: number; skipped: number; failed: number }, isDryRun: boolean, m: MigrationLocale): string[] {
  const labels = isDryRun ? m.history.dryRunCounts : m.history.counts;
  return [labels.migrated(tally.migrated), labels.skipped(tally.skipped), labels.failed(tally.failed)];
}

export interface HistoryRow extends RunView {
  usersCounts: string[];
  subscriptionsCounts: string[];
  href: string;
  linkLabel: string;
}

export interface ActiveRunView {
  text: string;
  href?: string;
}

export interface LatestRunBanner {
  title: string;
  text: string;
  href: string;
}

export interface FailureSectionView {
  id: string;
  reason: string;
  label: string;
  summary: string;
  caption: string;
  isExpanded: boolean;
  hasDetail: boolean;
  rows: FailureSectionReport["rows"];
  csvHref: string;
  csvHiddenText: string;
  pagination?: {
    landmarkLabel: string;
    previous?: { href: string; labelText: string };
    next?: { href: string; labelText: string };
    items: { number: number; href: string; current: boolean }[];
  };
}

interface SectionLinks {
  runHref: string;
  m: MigrationLocale;
}
