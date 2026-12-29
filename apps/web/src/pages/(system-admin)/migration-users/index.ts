import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describeRunStartForAudit,
  findRecentUserRuns,
  getUserMigrationSummary,
  isUserSourceConfigured,
  type MigrationLocale,
  migrationEn,
  RUN_MODE,
  RUN_TRIGGER,
  recoverStaleRuns,
  startUserMigration,
  toActiveRunView,
  toHistoryRow,
  toLatestRunBanner,
  toRunActor,
  USERS_AREA,
  type UserMigrationSummary,
  validateUserMigrationOptions
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-users/index";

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

  res.render(TEMPLATE, {
    ...en,
    isConfigured: isUserSourceConfigured(),
    notConfiguredText: migrationEn.notConfigured,
    activeRun: toActiveRunView(summary.activeRun, migrationEn),
    summaryRows: toSummaryRows(summary),
    latestRunBanner: toLatestRunBanner(USERS_AREA, summary.latestRun, migrationEn),
    scopeLabels: migrationEn.scopes,
    history: runs.map((run) => toHistoryRow(USERS_AREA, run, migrationEn)),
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
            // Only an admin on this page can start a dry run, so it always has an email
            wouldMigrate.startedByEmail ?? ""
          )
        : en.summary.newDataNeedsDryRun
    },
    {
      key: en.summary.lastMigration,
      value: lastMigration ? describeLastMigration(lastMigration) : en.summary.noMigrationsYet
    }
  ].map(({ key, value }) => ({ key: { text: key }, value: { text: value } }));
}

// A scheduled run has no person behind it, so it is described by its trigger rather than a (null) email
function describeLastMigration(lastMigration: NonNullable<UserMigrationSummary["lastMigration"]>): string {
  const startedAt = migrationEn.formatDateTime(lastMigration.startedAt);
  const status = migrationEn.statuses[lastMigration.status as keyof MigrationLocale["statuses"]] ?? lastMigration.status;
  return lastMigration.triggerType === RUN_TRIGGER.SCHEDULED
    ? en.summary.lastMigrationScheduledValue(startedAt, status)
    : en.summary.lastMigrationValue(startedAt, lastMigration.startedByEmail ?? "", status);
}

interface PageState {
  errors?: { text: string; href: string }[];
  fieldErrors?: Record<string, { text: string; highlight: string[] }>;
  data?: Record<string, unknown>;
}
