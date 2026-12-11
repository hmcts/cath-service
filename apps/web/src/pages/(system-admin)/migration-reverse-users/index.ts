import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describeRunStartForAudit,
  findRecentAreaRuns,
  getReverseUserMigrationSummary,
  isOgCathTargetConfigured,
  type MigrationLocale,
  migrationCy,
  migrationEn,
  REVERSE_USERS_AREA,
  type ReverseUserMigrationSummary,
  RUN_MODE,
  recoverStaleRuns,
  startReverseUserMigration,
  toActiveRunView,
  toHistoryRow,
  toLatestRunBanner,
  toRunActor,
  validateReverseUserMigrationOptions
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-reverse-users/index";

const getHandler = async (_req: Request, res: Response) => {
  await recoverStaleRuns();
  await renderPage(res, {});
};

const postHandler = async (req: Request, res: Response) => {
  const { t, lngParam } = getLocale(res);
  const isStart = req.body?.action === "start";

  if (!isOgCathTargetConfigured()) {
    req.auditMetadata = { shouldLog: false };
    return renderPage(res, { data: req.body });
  }

  req.auditMetadata = { action: isStart ? AuditLogAction.MIGRATE_REVERSE_USERS : AuditLogAction.MIGRATE_REVERSE_USERS_DRY_RUN };
  const validation = validateReverseUserMigrationOptions(req.body, t.validation);
  if (validation.kind === "invalid") {
    return renderPage(res, { errors: validation.errors, fieldErrors: validation.fieldErrors, data: req.body });
  }

  // Starting is confirmed on the next page, which also checks there is a matching dry run from the last hour
  if (isStart) {
    req.session.migrationReverseUsers = { pendingOptions: validation.options };
    return res.redirect(`/migration-reverse-users-confirm${lngParam}`);
  }

  const result = await startReverseUserMigration({ mode: RUN_MODE.DRY_RUN, options: validation.options, actor: toRunActor(req.user!) });
  if (result.kind === "already-running") {
    req.auditMetadata = { shouldLog: false };
    return res.redirect(`/migration-reverse-users${lngParam}`);
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_REVERSE_USERS_DRY_RUN,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.DRY_RUN, validation.options)
  };
  res.redirect(`/migration-reverse-users-run/${result.runId}${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, state: PageState) {
  const { t, m, lngParam } = getLocale(res);
  const [summary, runs] = await Promise.all([getReverseUserMigrationSummary(), findRecentAreaRuns(REVERSE_USERS_AREA)]);

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    isConfigured: isOgCathTargetConfigured(),
    notConfiguredText: m.reverseUsers.notConfigured,
    activeRun: toActiveRunView(summary.activeRun, m, lngParam),
    summaryRows: toSummaryRows(summary, t, m),
    latestRunBanner: toLatestRunBanner(REVERSE_USERS_AREA, summary.latestRun, m, lngParam),
    scopeLabels: m.reverseUsers.scopes,
    history: runs.map((run) => toHistoryRow(REVERSE_USERS_AREA, run, m, lngParam)),
    errors: state.errors,
    fieldErrors: state.fieldErrors ?? {},
    data: state.data ?? {}
  });
}

function getLocale(res: Response) {
  const isWelsh = res.locals.locale === "cy";
  return { t: isWelsh ? cy : en, m: isWelsh ? migrationCy : migrationEn, lngParam: isWelsh ? "?lng=cy" : "" };
}

function toSummaryRows(summary: ReverseUserMigrationSummary, t: Content, m: MigrationLocale) {
  const { missingOrDifferent, lastMigration } = summary;
  return [
    {
      key: t.summary.missingOrDifferent,
      value: missingOrDifferent
        ? t.summary.fromDryRun(
            missingOrDifferent.users,
            missingOrDifferent.subscriptions,
            m.formatDateTime(missingOrDifferent.asAt),
            missingOrDifferent.startedByEmail
          )
        : t.summary.needsDryRun
    },
    {
      key: t.summary.lastReverseMigration,
      value: lastMigration
        ? t.summary.lastMigrationValue(
            m.formatDateTime(lastMigration.startedAt),
            lastMigration.startedByEmail,
            m.statuses[lastMigration.status as keyof MigrationLocale["statuses"]] ?? lastMigration.status
          )
        : t.summary.noRunsYet
    }
  ].map(({ key, value }) => ({ key: { text: key }, value: { text: value } }));
}

type Content = typeof en | typeof cy;

interface PageState {
  errors?: { text: string; href: string }[];
  fieldErrors?: Record<string, { text: string; highlight: string[] }>;
  data?: Record<string, unknown>;
}
