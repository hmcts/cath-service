import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describeRunStartForAudit,
  findRecentUserRuns,
  getUserMigrationSummary,
  isUserSourceConfigured,
  type MigrationLocale,
  migrationEn,
  RUN_MODE,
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
import { en } from "./en.js";

const TEMPLATE = "migration-users/index";
const ATTENTION_STATUSES = ["FAILED", "COMPLETED_WITH_ERRORS"];

const getHandler = async (req: Request, res: Response) => {
  await recoverStaleRuns();

  // The confirmation page looks the individual user up in OG CaTH, and sends them back here if it cannot find them
  const lookupError = req.session.migrationUsers?.lookupError;
  if (lookupError) {
    req.session.migrationUsers = {};
    const text = lookupError.kind === "ambiguous" ? en.lookupErrors.ambiguous : en.lookupErrors.notFound;
    return renderPage(res, {
      errors: [{ text, href: "#individualQuery" }],
      fieldErrors: { individualQuery: { text, highlight: [] } },
      data: { scope: "INDIVIDUAL", individualQuery: lookupError.query }
    });
  }

  await renderPage(res, {});
};

const postHandler = async (req: Request, res: Response) => {
  const isStart = req.body?.action === "start";

  if (!isUserSourceConfigured()) {
    req.auditMetadata = { shouldLog: false };
    return renderPage(res, { data: req.body });
  }

  req.auditMetadata = { action: isStart ? AuditLogAction.MIGRATE_USERS : AuditLogAction.MIGRATE_USERS_DRY_RUN };
  const validation = validateUserMigrationOptions(req.body, en.validation);
  if (validation.kind === "invalid") {
    return renderPage(res, { errors: validation.errors, fieldErrors: validation.fieldErrors, data: req.body });
  }

  // Starting a migration is confirmed on the next page, which shows how many records will move
  if (isStart) {
    req.session.migrationUsers = { pendingOptions: validation.options };
    return res.redirect("/migration-users-confirm");
  }

  const result = await startUserMigration({ mode: RUN_MODE.DRY_RUN, options: validation.options, actor: toRunActor(req.user!) });
  if (result.kind === "already-running") {
    req.auditMetadata = { shouldLog: false };
    return res.redirect("/migration-users");
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_USERS_DRY_RUN,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.DRY_RUN, validation.options)
  };
  res.redirect(`/migration-users-run/${result.runId}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, state: PageState) {
  const [summary, runs] = await Promise.all([getUserMigrationSummary(), findRecentUserRuns()]);
  const activeRun = summary.activeRun;

  res.render(TEMPLATE, {
    ...en,
    isConfigured: isUserSourceConfigured(),
    notConfiguredText: migrationEn.notConfigured,
    activeRun: activeRun
      ? {
          text: migrationEn.alreadyRunning(
            migrationEn.areas[activeRun.area as keyof MigrationLocale["areas"]] ?? activeRun.area,
            activeRun.startedByEmail,
            migrationEn.formatDateTime(activeRun.startedAt)
          ),
          href: activeRun.area === "USERS" ? `/migration-users-run/${activeRun.runId}` : undefined
        }
      : undefined,
    summaryRows: toSummaryRows(summary),
    latestRunBanner: toLatestRunBanner(summary),
    scopeLabels: migrationEn.scopes,
    history: runs.map((run) => toHistoryRow(toUserRunView(run, migrationEn))),
    errors: state.errors,
    fieldErrors: state.fieldErrors ?? {},
    data: state.data ?? {}
  });
}

function toSummaryRows(summary: UserMigrationSummary) {
  const asAt = (count: number, at: Date) => en.summary.asAt(count, migrationEn.formatDateTime(at));
  const { ogCath, wouldMigrate, lastMigration } = summary;

  return [
    { key: en.summary.ogUsers, value: ogCath ? asAt(ogCath.users, ogCath.asAt) : en.summary.notCountedYet },
    { key: en.summary.ogSubscriptions, value: ogCath ? asAt(ogCath.subscriptions, ogCath.asAt) : en.summary.notCountedYet },
    { key: en.summary.aiUsers, value: String(summary.aiCath.users) },
    { key: en.summary.aiSubscriptions, value: String(summary.aiCath.subscriptions) },
    {
      key: en.summary.newData,
      value: wouldMigrate
        ? en.summary.newDataFromDryRun(
            wouldMigrate.users,
            wouldMigrate.subscriptions,
            migrationEn.formatDateTime(wouldMigrate.asAt),
            wouldMigrate.startedByEmail
          )
        : en.summary.newDataNeedsDryRun
    },
    {
      key: en.summary.lastMigration,
      value: lastMigration
        ? en.summary.lastMigrationValue(
            migrationEn.formatDateTime(lastMigration.startedAt),
            lastMigration.startedByEmail,
            migrationEn.statuses[lastMigration.status as keyof MigrationLocale["statuses"]] ?? lastMigration.status
          )
        : en.summary.noMigrationsYet
    }
  ].map(({ key, value }) => ({ key: { text: key }, value: { text: value } }));
}

// Decision 3: the page alerts on the latest run when it failed or completed with errors
function toLatestRunBanner(summary: UserMigrationSummary) {
  const run = summary.latestRun;
  if (!run || !ATTENTION_STATUSES.includes(run.status)) return undefined;
  const view = toUserRunView(run, migrationEn);
  return {
    title: en.latestRunProblem,
    text: [en.latestRunFailed(view.startedAt, view.statusTag.text), view.reasonText].filter(Boolean).join(" "),
    href: `/migration-users-run/${run.runId}`
  };
}

function toHistoryRow(view: UserRunView) {
  const [users, subscriptions] = view.tallies;
  return {
    ...view,
    usersCounts: toCountLines(users, view.isDryRun),
    subscriptionsCounts: toCountLines(subscriptions, view.isDryRun),
    href: `/migration-users-run/${view.runId}`,
    linkLabel: en.historyLabels.viewRunLabel(view.startedAt)
  };
}

function toCountLines(tally: { migrated: number; skipped: number; failed: number }, isDryRun: boolean): string[] {
  const labels = isDryRun ? en.dryRunCounts : en.counts;
  return [labels.migrated(tally.migrated), labels.skipped(tally.skipped), labels.failed(tally.failed)];
}

interface PageState {
  errors?: { text: string; href: string }[];
  fieldErrors?: Record<string, { text: string; highlight: string[] }>;
  data?: Record<string, unknown>;
}
