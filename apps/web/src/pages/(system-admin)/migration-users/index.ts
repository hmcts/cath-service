import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  type ActiveRun,
  describeRunStartForAudit,
  findRecentUserRuns,
  getUserMigrationSummary,
  isUserSourceConfigured,
  type MigrationLocale,
  migrationCy,
  migrationEn,
  RUN_MODE,
  RUN_TRIGGER,
  recoverStaleRuns,
  startUserMigration,
  toRunActor,
  toUserRunView,
  type UserMigrationSummary,
  type UserRunView,
  validateUserMigrationOptions
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-users/index";
const ATTENTION_STATUSES = ["FAILED", "COMPLETED_WITH_ERRORS"];

const getHandler = async (req: Request, res: Response) => {
  await recoverStaleRuns();

  // The confirmation page looks the individual user up in OG CaTH, and sends them back here if it cannot find them
  const lookupError = req.session.migrationUsers?.lookupError;
  if (lookupError) {
    const { t } = getLocale(res);
    req.session.migrationUsers = {};
    const text = lookupError.kind === "ambiguous" ? t.lookupErrors.ambiguous : t.lookupErrors.notFound;
    return renderPage(res, {
      errors: [{ text, href: "#individualQuery" }],
      fieldErrors: { individualQuery: { text, highlight: [] } },
      data: { scope: "INDIVIDUAL", individualQuery: lookupError.query }
    });
  }

  await renderPage(res, {});
};

const postHandler = async (req: Request, res: Response) => {
  const { t, lngParam } = getLocale(res);
  const isStart = req.body?.action === "start";

  if (!isUserSourceConfigured()) {
    req.auditMetadata = { shouldLog: false };
    return renderPage(res, { data: req.body });
  }

  req.auditMetadata = { action: isStart ? AuditLogAction.MIGRATE_USERS : AuditLogAction.MIGRATE_USERS_DRY_RUN };
  const validation = validateUserMigrationOptions(req.body, t.validation);
  if (validation.kind === "invalid") {
    return renderPage(res, { errors: validation.errors, fieldErrors: validation.fieldErrors, data: req.body });
  }

  // Starting a migration is confirmed on the next page, which shows how many records will move
  if (isStart) {
    req.session.migrationUsers = { pendingOptions: validation.options };
    return res.redirect(`/migration-users-confirm${lngParam}`);
  }

  const result = await startUserMigration({ mode: RUN_MODE.DRY_RUN, options: validation.options, actor: toRunActor(req.user!) });
  if (result.kind === "already-running") {
    req.auditMetadata = { shouldLog: false };
    return res.redirect(`/migration-users${lngParam}`);
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_USERS_DRY_RUN,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.DRY_RUN, validation.options)
  };
  res.redirect(`/migration-users-run/${result.runId}${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, state: PageState) {
  const { t, m, lngParam } = getLocale(res);
  const [summary, runs] = await Promise.all([getUserMigrationSummary(), findRecentUserRuns()]);
  const activeRun = summary.activeRun;

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    isConfigured: isUserSourceConfigured(),
    notConfiguredText: m.notConfigured,
    activeRun: activeRun
      ? { text: describeActiveRun(activeRun, m), href: activeRun.area === "USERS" ? `/migration-users-run/${activeRun.runId}${lngParam}` : undefined }
      : undefined,
    summaryRows: toSummaryRows(summary, t, m),
    latestRunBanner: toLatestRunBanner(summary, t, m, lngParam),
    scopeLabels: m.scopes,
    history: runs.map((run) => toHistoryRow(toUserRunView(run, m), t, lngParam)),
    errors: state.errors,
    fieldErrors: state.fieldErrors ?? {},
    data: state.data ?? {}
  });
}

function getLocale(res: Response) {
  const isWelsh = res.locals.locale === "cy";
  return { t: isWelsh ? cy : en, m: isWelsh ? migrationCy : migrationEn, lngParam: isWelsh ? "?lng=cy" : "" };
}

// A scheduled run has no person behind it, so it is described by its trigger rather than a (null) email
function describeActiveRun(activeRun: ActiveRun, m: MigrationLocale): string {
  const area = m.areas[activeRun.area as keyof MigrationLocale["areas"]] ?? activeRun.area;
  const startedAt = m.formatDateTime(activeRun.startedAt);
  return activeRun.triggerType === RUN_TRIGGER.SCHEDULED
    ? m.alreadyRunningScheduled(area, startedAt)
    : m.alreadyRunning(area, activeRun.startedByEmail ?? "", startedAt);
}

function toSummaryRows(summary: UserMigrationSummary, t: Content, m: MigrationLocale) {
  const asAt = (count: number, at: Date) => t.summary.asAt(count, m.formatDateTime(at));
  const { ogCath, wouldMigrate, lastMigration } = summary;

  return [
    { key: t.summary.ogUsers, value: ogCath ? asAt(ogCath.users, ogCath.asAt) : t.summary.notCountedYet },
    { key: t.summary.ogSubscriptions, value: ogCath ? asAt(ogCath.subscriptions, ogCath.asAt) : t.summary.notCountedYet },
    { key: t.summary.aiUsers, value: String(summary.aiCath.users) },
    { key: t.summary.aiSubscriptions, value: String(summary.aiCath.subscriptions) },
    {
      key: t.summary.newData,
      value: wouldMigrate
        ? t.summary.newDataFromDryRun(
            wouldMigrate.users,
            wouldMigrate.subscriptions,
            m.formatDateTime(wouldMigrate.asAt),
            // Only an admin on this page can start a dry run, so it always has an email
            wouldMigrate.startedByEmail ?? ""
          )
        : t.summary.newDataNeedsDryRun
    },
    {
      key: t.summary.lastMigration,
      value: lastMigration ? describeLastMigration(lastMigration, t, m) : t.summary.noMigrationsYet
    }
  ].map(({ key, value }) => ({ key: { text: key }, value: { text: value } }));
}

function describeLastMigration(lastMigration: NonNullable<UserMigrationSummary["lastMigration"]>, t: Content, m: MigrationLocale): string {
  const startedAt = m.formatDateTime(lastMigration.startedAt);
  const status = m.statuses[lastMigration.status as keyof MigrationLocale["statuses"]] ?? lastMigration.status;
  return lastMigration.triggerType === RUN_TRIGGER.SCHEDULED
    ? t.summary.lastMigrationScheduledValue(startedAt, status)
    : t.summary.lastMigrationValue(startedAt, lastMigration.startedByEmail ?? "", status);
}

// Decision 3: the page alerts on the latest run when it failed or completed with errors
function toLatestRunBanner(summary: UserMigrationSummary, t: Content, m: MigrationLocale, lngParam: string) {
  const run = summary.latestRun;
  if (!run || !ATTENTION_STATUSES.includes(run.status)) return undefined;
  const view = toUserRunView(run, m);
  return {
    title: t.latestRunProblem,
    text: [t.latestRunFailed(view.startedAt, view.statusTag.text), view.reasonText].filter(Boolean).join(" "),
    href: `/migration-users-run/${run.runId}${lngParam}`
  };
}

function toHistoryRow(view: UserRunView, t: Content, lngParam: string) {
  const [users, subscriptions] = view.tallies;
  return {
    ...view,
    usersCounts: toCountLines(users, view.isDryRun, t),
    subscriptionsCounts: toCountLines(subscriptions, view.isDryRun, t),
    href: `/migration-users-run/${view.runId}${lngParam}`,
    linkLabel: t.historyLabels.viewRunLabel(view.startedAt)
  };
}

function toCountLines(tally: { migrated: number; skipped: number; failed: number }, isDryRun: boolean, t: Content): string[] {
  const labels = isDryRun ? t.dryRunCounts : t.counts;
  return [labels.migrated(tally.migrated), labels.skipped(tally.skipped), labels.failed(tally.failed)];
}

type Content = typeof en | typeof cy;

interface PageState {
  errors?: { text: string; href: string }[];
  fieldErrors?: Record<string, { text: string; highlight: string[] }>;
  data?: Record<string, unknown>;
}
