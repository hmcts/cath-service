import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findMigratableDryRunOptions, getUserMigrationRun, migrationEn, toFailureSectionView, toUserRunView } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-users-run/[runId]/index";
const PAGE_SIZE = 50;

const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const reason = typeof req.query.reason === "string" ? req.query.reason : undefined;
  const pageParam = Array.isArray(req.query.page) ? req.query.page[0] : req.query.page;
  const requestedPage = Number.parseInt(typeof pageParam === "string" ? pageParam : "1", 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const report = await getUserMigrationRun(runId, { reason, page }, PAGE_SIZE, migrationEn);
  if (!report) {
    return res.status(404).render("errors/404");
  }

  const run = toUserRunView(report.run, migrationEn);
  const runHref = `/migration-users-run/${run.runId}`;

  res.render(TEMPLATE, {
    ...en,
    run,
    detailRows: [
      [en.details.type, run.modeText],
      [en.details.usersSelected, run.optionsText],
      [en.details.started, run.startedAt],
      [en.details.startedBy, run.startedByEmail],
      [en.details.finished, run.finishedAt ?? en.details.notFinished]
    ].map(([key, value]) => ({ key: { text: key }, value: { text: value } })),
    hasUserChanges: report.userCount > 0,
    userChangesHeading: run.isDryRun ? en.userChanges.dryRunHeading : en.userChanges.heading,
    userChangeRows: (
      [
        [en.userChanges.usersChanged, report.existingUserChanges.usersChanged],
        [en.userChanges.detailsUpdated, report.existingUserChanges.detailsUpdated],
        [en.userChanges.subscriptionsAdded, report.existingUserChanges.subscriptionsAdded],
        [en.userChanges.subscriptionsRemoved, report.existingUserChanges.subscriptionsRemoved],
        [en.userChanges.listPreferencesChanged, report.existingUserChanges.listPreferencesChanged]
      ] as const
    ).map(([label, count]) => [{ text: label }, { text: String(count), format: "numeric" }]),
    failureSections: report.failureSections.map((section) => toFailureSectionView(section, { runHref, m: migrationEn })),
    failureHeadings: migrationEn.csvHeadings,
    totalFailures: report.totalFailures,
    hasUsersExcel: report.userCount > 0 && !run.isInProgress,
    usersExcelHref: `${runHref}/users`,
    startMigrationAction: runHref,
    csvHref: `${runHref}/failures`,
    refreshHref: runHref
  });
};

// Migrates the same users as a finished dry run through the usual confirmation page, which counts them again from
// OG CaTH and asks the admin to confirm. Starting the run here would skip that check
const postHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  // Only a redirect: the confirmation page audits the migration it starts
  req.auditMetadata = { shouldLog: false };

  const options = await findMigratableDryRunOptions(runId);
  if (!options) {
    return res.redirect(`/migration-users-run/${encodeURIComponent(runId)}`);
  }

  req.session.migrationUsers = { pendingOptions: options };
  res.redirect("/migration-users-confirm");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
