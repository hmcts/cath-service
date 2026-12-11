import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  countReverseRunUsers,
  findStartableReverseDryRunOptions,
  getAreaRunReport,
  migrationCy,
  migrationEn,
  REVERSE_USERS_AREA,
  toAreaRunView,
  toFailureSectionView
} from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-reverse-users-run/[runId]/index";
const PAGE_SIZE = 50;

// A users run, or any run ID that is not a UUID, is a 404 here
const getHandler = async (req: Request, res: Response) => {
  const isWelsh = res.locals.locale === "cy";
  const t = isWelsh ? cy : en;
  const m = isWelsh ? migrationCy : migrationEn;
  const lngParam = isWelsh ? "?lng=cy" : "";
  const lngSuffix = isWelsh ? "&lng=cy" : "";
  const runId = getParam(req.params, "runId") ?? "";
  const reason = typeof req.query.reason === "string" ? req.query.reason : undefined;
  const requestedPage = Number.parseInt(String(req.query.page ?? "1"), 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const report = await getAreaRunReport(REVERSE_USERS_AREA, runId, { reason, page }, PAGE_SIZE, m);
  if (!report) {
    return res.status(404).render("errors/404");
  }

  const run = toAreaRunView(REVERSE_USERS_AREA, report.run, m);
  const runHref = `/migration-reverse-users-run/${run.runId}`;
  const [userCount, startableOptions] = await Promise.all([countReverseRunUsers(run.runId), findStartableReverseDryRunOptions(run.runId, new Date())]);

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    run,
    detailRows: [
      [t.details.type, run.modeText],
      [t.details.recordsSelected, run.optionsText],
      [t.details.started, run.startedAt],
      [t.details.startedBy, run.startedByEmail],
      [t.details.finished, run.finishedAt ?? t.details.notFinished]
    ].map(([key, value]) => ({ key: { text: key }, value: { text: value } })),
    failureSections: report.failureSections.map((section) => toFailureSectionView(section, { runHref, lngSuffix, m })),
    failureHeadings: { ...m.csvHeadings, ogUserId: m.reverseUsers.userIdHeading },
    totalFailures: report.totalFailures,
    canStartMigration: startableOptions !== undefined,
    startMigrationAction: `${runHref}${lngParam}`,
    hasUsersExcel: userCount > 0 && !run.isInProgress,
    usersHint: run.isDryRun ? t.dryRunUsersHint : t.usersHint,
    usersExcelHref: `${runHref}/users${lngParam}`,
    csvHref: `${runHref}/failures${lngParam}`,
    refreshHref: `${runHref}${lngParam}`
  });
};

// Migrates the same records as this dry run through the confirm page, which checks the one-hour gate again and asks
// the admin to confirm. Starting the run here would skip that check
const postHandler = async (req: Request, res: Response) => {
  const lngParam = res.locals.locale === "cy" ? "?lng=cy" : "";
  const runId = getParam(req.params, "runId") ?? "";
  // Only a redirect: the confirm page audits the migration it starts
  req.auditMetadata = { shouldLog: false };

  const options = await findStartableReverseDryRunOptions(runId, new Date());
  if (!options) {
    return res.redirect(`/migration-reverse-users-run/${encodeURIComponent(runId)}${lngParam}`);
  }

  req.session.migrationReverseUsers = { pendingOptions: options };
  res.redirect(`/migration-reverse-users-confirm${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
