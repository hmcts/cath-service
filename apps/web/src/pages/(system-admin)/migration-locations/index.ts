import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describeRunForAudit,
  type FailureReason,
  getLocationMigrationOverview,
  type NotRemovedLocation,
  RUN_STATUS,
  type RunOutcome,
  type RunStatus,
  type RunSummary,
  runDryRun
} from "@hmcts/location-migration";
import { AuditLogAction, logAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-locations/index";
const NO_VALUE = "—";
const STATUS_TAG_CLASS: Record<RunStatus, string> = {
  COMPLETED: "govuk-tag--green",
  IN_PROGRESS: "govuk-tag--blue",
  FAILED: "govuk-tag--red"
};
const FAILURE_REASON_KEY: Record<FailureReason, keyof (typeof en)["failureReasons"]> = {
  "not-configured": "notConfigured",
  "token-failure": "tokenFailure",
  unreachable: "unreachable",
  timeout: "timeout",
  "http-error": "httpError",
  "invalid-payload": "invalidPayload",
  blocked: "blocked",
  "plan-changed": "planChanged",
  "transaction-failed": "transactionFailed",
  interrupted: "interrupted",
  "stale-dry-run": "staleDryRun",
  "unexpected-error": "unexpectedError"
};
const COUNT_KEYS = ["added", "changed", "idChanged", "removed", "unchanged", "notRemoved"] as const;
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  timeZone: "Europe/London",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit"
};

const getHandler = async (_req: Request, res: Response) => {
  await renderPage(res);
};

const postHandler = async (req: Request, res: Response) => {
  // The generic audit middleware would record "Completed successfully" for a failed run too
  req.auditMetadata = { shouldLog: false };

  const outcome = await runDryRun({ userId: req.user?.id ?? "unknown", email: req.user?.email ?? "unknown" });
  await audit(req, outcome);

  if (outcome.kind === "rejected") {
    return renderPage(res, [{ text: en.failureReasons.alreadyRunning, href: "#dry-run" }]);
  }
  res.redirect("/migration-locations");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, errors?: { text: string; href: string }[]) {
  const { aiLocationCount, runs, latestRun } = await getLocationMigrationOverview();
  const latestCompleted = runs.find((run) => run.status === RUN_STATUS.completed);
  const latestCounted = runs.find((run) => run.counts !== null);
  const usableDryRun = latestRun && isUsableDryRun(latestRun) ? latestRun : null;

  res.render(TEMPLATE, {
    ...en,
    errors,
    outcomeText: en.outcome,
    notRemovedText: en.notRemoved,
    summaryRows: [
      { key: { text: en.summary.aiLocations }, value: { text: String(aiLocationCount) } },
      { key: { text: en.summary.ogLocations }, value: { text: latestCounted?.counts ? String(latestCounted.counts.ogLocations) : en.summary.notKnown } },
      {
        key: { text: en.summary.lastRun },
        value: { text: latestRun ? `${formatDateTime(latestRun.startedAt)} ${en.summary.by} ${latestRun.startedByEmail}` : en.summary.noRuns }
      }
    ],
    outcome: latestRun ? toOutcomeView(latestRun) : null,
    startMigrationHref: usableDryRun ? `/migration-locations-confirm?dryRunId=${usableDryRun.id}` : null,
    runs: runs.map(toRunView),
    notRemoved: (latestCompleted?.notRemoved ?? []).map((location) => ({
      locationId: String(location.locationId),
      name: location.name,
      reason: describeUsage(location)
    }))
  });
}

function toOutcomeView(run: RunSummary) {
  if (run.status === RUN_STATUS.inProgress) {
    return { kind: "inProgress", title: en.outcome.inProgressTitle };
  }
  if (run.status === RUN_STATUS.failed) {
    return { kind: "failed", title: en.outcome.failedTitle, reason: reasonText(run.failureReason), downloadHref: downloadHref(run) };
  }
  return {
    kind: run.isDryRun ? "dryRun" : "migration",
    title: run.isDryRun ? en.outcome.dryRunCompleteTitle : en.outcome.migrationCompleteTitle,
    counts: COUNT_KEYS.map((key) => ({ label: en.counts[key], value: String(run.counts?.[key] ?? 0) })),
    isBlocked: run.blockingIssueCount > 0,
    blockingIssueCount: run.blockingIssueCount,
    downloadHref: downloadHref(run)
  };
}

function toRunView(run: RunSummary) {
  const started = formatDateTime(run.startedAt);
  return {
    started,
    runBy: run.startedByEmail,
    isDryRun: run.isDryRun,
    statusText: en.statuses[run.status],
    statusClass: STATUS_TAG_CLASS[run.status],
    reason: run.status === RUN_STATUS.failed ? reasonText(run.failureReason) : null,
    counts: COUNT_KEYS.map((key) => (run.counts ? String(run.counts[key]) : NO_VALUE)),
    downloadHref: downloadHref(run)
  };
}

function isUsableDryRun(run: RunSummary): boolean {
  return run.isDryRun && run.status === RUN_STATUS.completed && run.blockingIssueCount === 0 && run.planHash !== null;
}

function downloadHref(run: RunSummary): string | null {
  return run.hasExcel ? `/migration-locations-download?runId=${run.id}` : null;
}

function reasonText(reason: FailureReason | null): string {
  return en.failureReasons[FAILURE_REASON_KEY[reason ?? "unexpected-error"]];
}

function describeUsage(location: NotRemovedLocation): string {
  const parts = [
    [location.artefacts, en.notRemoved.publication, en.notRemoved.publications],
    [location.archivedArtefacts, en.notRemoved.archivedPublication, en.notRemoved.archivedPublications],
    [location.subscriptions, en.notRemoved.subscription, en.notRemoved.subscriptions]
  ]
    .filter(([count]) => Number(count) > 0)
    .map(([count, singular, plural]) => `${count} ${count === 1 ? singular : plural}`);
  const listed = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ${en.notRemoved.and} ${parts.at(-1)}` : parts.join("");
  return `${en.notRemoved.usedBy} ${listed}`;
}

async function audit(req: Request, outcome: RunOutcome): Promise<void> {
  try {
    await logAction({
      userId: req.user?.id || "unknown",
      userEmail: req.user?.email || "unknown",
      userRole: req.user?.role || "SYSTEM_ADMIN",
      userProvenance: req.user?.provenance || "azure-ad",
      action: AuditLogAction.LOCATION_MIGRATION_DRY_RUN,
      details: describeRunForAudit(outcome)
    });
  } catch (error) {
    console.error("Failed to create location migration audit log entry:", error);
  }
}

function formatDateTime(date: Date): string {
  return date.toLocaleString("en-GB", DATE_TIME_OPTIONS);
}
