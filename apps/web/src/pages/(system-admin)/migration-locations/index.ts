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
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-locations/index";
const NO_VALUE = "—";
const STATUS_TAG_CLASS: Record<RunStatus, string> = {
  COMPLETED: "govuk-tag--green",
  IN_PROGRESS: "govuk-tag--blue",
  FAILED: "govuk-tag--red"
};
const FAILURE_REASON_KEY: Record<FailureReason, keyof Locale["failureReasons"]> = {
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
  const t = getLocale(res);
  // The generic audit middleware would record "Completed successfully" for a failed run too
  req.auditMetadata = { shouldLog: false };

  const outcome = await runDryRun({ userId: req.user?.id ?? "unknown", email: req.user?.email ?? "unknown" });
  await audit(req, outcome);

  if (outcome.kind === "rejected") {
    return renderPage(res, [{ text: t.failureReasons.alreadyRunning, href: "#dry-run" }]);
  }
  res.redirect(`/migration-locations${lngParamFor(t)}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, errors?: { text: string; href: string }[]) {
  const t = getLocale(res);
  const lngParam = lngParamFor(t);
  const { aiLocationCount, runs, latestRun } = await getLocationMigrationOverview();
  const latestCompleted = runs.find((run) => run.status === RUN_STATUS.completed);
  const latestCounted = runs.find((run) => run.counts !== null);
  const usableDryRun = latestRun && isUsableDryRun(latestRun) ? latestRun : null;

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    errors,
    outcomeText: t.outcome,
    notRemovedText: t.notRemoved,
    summaryRows: [
      { key: { text: t.summary.aiLocations }, value: { text: String(aiLocationCount) } },
      { key: { text: t.summary.ogLocations }, value: { text: latestCounted?.counts ? String(latestCounted.counts.ogLocations) : t.summary.notKnown } },
      {
        key: { text: t.summary.lastRun },
        value: { text: latestRun ? `${formatDateTime(latestRun.startedAt, t)} ${t.summary.by} ${latestRun.startedByEmail}` : t.summary.noRuns }
      }
    ],
    outcome: latestRun ? toOutcomeView(latestRun, t, lngParam) : null,
    startMigrationHref: usableDryRun ? `/migration-locations-confirm?dryRunId=${usableDryRun.id}${additionalLngParam(lngParam)}` : null,
    runs: runs.map((run) => toRunView(run, t, lngParam)),
    notRemoved: (latestCompleted?.notRemoved ?? []).map((location) => ({
      locationId: String(location.locationId),
      name: location.name,
      reason: describeUsage(location, t)
    }))
  });
}

function toOutcomeView(run: RunSummary, t: Locale, lngParam: string) {
  if (run.status === RUN_STATUS.inProgress) {
    return { kind: "inProgress", title: t.outcome.inProgressTitle };
  }
  if (run.status === RUN_STATUS.failed) {
    return { kind: "failed", title: t.outcome.failedTitle, reason: reasonText(run.failureReason, t), downloadHref: downloadHref(run, lngParam) };
  }
  return {
    kind: run.isDryRun ? "dryRun" : "migration",
    title: run.isDryRun ? t.outcome.dryRunCompleteTitle : t.outcome.migrationCompleteTitle,
    counts: COUNT_KEYS.map((key) => ({ label: t.counts[key], value: String(run.counts?.[key] ?? 0) })),
    isBlocked: run.blockingIssueCount > 0,
    blockingIssueCount: run.blockingIssueCount,
    downloadHref: downloadHref(run, lngParam)
  };
}

function toRunView(run: RunSummary, t: Locale, lngParam: string) {
  const started = formatDateTime(run.startedAt, t);
  return {
    started,
    runBy: run.startedByEmail,
    isDryRun: run.isDryRun,
    statusText: t.statuses[run.status],
    statusClass: STATUS_TAG_CLASS[run.status],
    reason: run.status === RUN_STATUS.failed ? reasonText(run.failureReason, t) : null,
    counts: COUNT_KEYS.map((key) => (run.counts ? String(run.counts[key]) : NO_VALUE)),
    downloadHref: downloadHref(run, lngParam)
  };
}

function isUsableDryRun(run: RunSummary): boolean {
  return run.isDryRun && run.status === RUN_STATUS.completed && run.blockingIssueCount === 0 && run.planHash !== null;
}

function downloadHref(run: RunSummary, lngParam: string): string | null {
  return run.hasExcel ? `/migration-locations-download?runId=${run.id}${additionalLngParam(lngParam)}` : null;
}

function additionalLngParam(lngParam: string): string {
  return lngParam ? "&lng=cy" : "";
}

function reasonText(reason: FailureReason | null, t: Locale): string {
  return t.failureReasons[FAILURE_REASON_KEY[reason ?? "unexpected-error"]];
}

function describeUsage(location: NotRemovedLocation, t: Locale): string {
  const parts = [
    [location.artefacts, t.notRemoved.publication, t.notRemoved.publications],
    [location.archivedArtefacts, t.notRemoved.archivedPublication, t.notRemoved.archivedPublications],
    [location.subscriptions, t.notRemoved.subscription, t.notRemoved.subscriptions]
  ]
    .filter(([count]) => Number(count) > 0)
    .map(([count, singular, plural]) => `${count} ${count === 1 ? singular : plural}`);
  const listed = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ${t.notRemoved.and} ${parts.at(-1)}` : parts.join("");
  return `${t.notRemoved.usedBy} ${listed}`;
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

function formatDateTime(date: Date, t: Locale): string {
  return date.toLocaleString(t === cy ? "cy-GB" : "en-GB", DATE_TIME_OPTIONS);
}

function getLocale(res: Response): Locale {
  return res.locals.locale === "cy" ? cy : en;
}

function lngParamFor(t: Locale): string {
  return t === cy ? "?lng=cy" : "";
}

type Locale = typeof en | typeof cy;
