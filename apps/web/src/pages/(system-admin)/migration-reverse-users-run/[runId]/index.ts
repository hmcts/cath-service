import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  countReverseRunUsers,
  findStartableReverseDryRunOptions,
  getAreaRunReport,
  migrationEn,
  REVERSE_USERS_AREA,
  toAreaRunView,
  toFailureSectionView
} from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-reverse-users-run/[runId]/index";
const PAGE_SIZE = 50;

// A users run, or any run ID that is not a UUID, is a 404 here
const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const reason = typeof req.query.reason === "string" ? req.query.reason : undefined;
  const pageParam = Array.isArray(req.query.page) ? req.query.page[0] : req.query.page;
  const requestedPage = Number.parseInt(typeof pageParam === "string" ? pageParam : "1", 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const report = await getAreaRunReport(REVERSE_USERS_AREA, runId, { reason, page }, PAGE_SIZE, migrationEn);
  if (!report) {
    return res.status(404).render("errors/404");
  }

  const run = toAreaRunView(REVERSE_USERS_AREA, report.run, migrationEn);
  const runHref = `/migration-reverse-users-run/${run.runId}`;
  const [userCount, startableOptions] = await Promise.all([countReverseRunUsers(run.runId), findStartableReverseDryRunOptions(run.runId, new Date())]);

  res.render(TEMPLATE, {
    ...en,
    run,
    detailRows: [
      [en.details.type, run.modeText],
      [en.details.recordsSelected, run.optionsText],
      [en.details.started, run.startedAt],
      [en.details.startedBy, run.startedByEmail],
      [en.details.finished, run.finishedAt ?? en.details.notFinished]
    ].map(([key, value]) => ({ key: { text: key }, value: { text: value } })),
    failureSections: report.failureSections.map((section) => toFailureSectionView(section, { runHref, m: migrationEn })),
    failureHeadings: { ...migrationEn.csvHeadings, ogUserId: migrationEn.reverseUsers.userIdHeading },
    totalFailures: report.totalFailures,
    canStartMigration: startableOptions !== undefined,
    startMigrationAction: runHref,
    hasUsersExcel: userCount > 0 && !run.isInProgress,
    usersHint: run.isDryRun ? en.dryRunUsersHint : en.usersHint,
    usersExcelHref: `${runHref}/users`,
    csvHref: `${runHref}/failures`,
    refreshHref: runHref
  });
};

// Migrates the same records as this dry run through the confirm page, which checks the one-hour gate again and asks
// the admin to confirm. Starting the run here would skip that check
const postHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  // Only a redirect: the confirm page audits the migration it starts
  req.auditMetadata = { shouldLog: false };

  const options = await findStartableReverseDryRunOptions(runId, new Date());
  if (!options) {
    return res.redirect(`/migration-reverse-users-run/${encodeURIComponent(runId)}`);
  }

  req.session.migrationReverseUsers = { pendingOptions: options };
  res.redirect("/migration-reverse-users-confirm");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
