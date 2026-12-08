import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findMigratableDryRunOptions, getUserMigrationRun, migrationCy, migrationEn, toFailureSectionView, toUserRunView } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-users-run/[runId]/index";
const PAGE_SIZE = 50;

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

  const report = await getUserMigrationRun(runId, { reason, page }, PAGE_SIZE, m);
  if (!report) {
    return res.status(404).render("errors/404");
  }

  const run = toUserRunView(report.run, m);
  const runHref = `/migration-users-run/${run.runId}`;

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    run,
    detailRows: [
      [t.details.type, run.modeText],
      [t.details.usersSelected, run.optionsText],
      [t.details.started, run.startedAt],
      [t.details.startedBy, run.startedByEmail],
      [t.details.finished, run.finishedAt ?? t.details.notFinished]
    ].map(([key, value]) => ({ key: { text: key }, value: { text: value } })),
    hasUserChanges: report.userCount > 0,
    userChangesHeading: run.isDryRun ? t.userChanges.dryRunHeading : t.userChanges.heading,
    userChangeRows: (
      [
        [t.userChanges.usersChanged, report.existingUserChanges.usersChanged],
        [t.userChanges.detailsUpdated, report.existingUserChanges.detailsUpdated],
        [t.userChanges.subscriptionsAdded, report.existingUserChanges.subscriptionsAdded],
        [t.userChanges.subscriptionsRemoved, report.existingUserChanges.subscriptionsRemoved],
        [t.userChanges.listPreferencesChanged, report.existingUserChanges.listPreferencesChanged]
      ] as const
    ).map(([label, count]) => [{ text: label }, { text: String(count), format: "numeric" }]),
    failureSections: report.failureSections.map((section) => toFailureSectionView(section, { runHref, lngSuffix, m })),
    failureHeadings: m.csvHeadings,
    totalFailures: report.totalFailures,
    hasUsersExcel: report.userCount > 0 && !run.isInProgress,
    usersExcelHref: `${runHref}/users${lngParam}`,
    startMigrationAction: `${runHref}${lngParam}`,
    csvHref: `${runHref}/failures${lngParam}`,
    refreshHref: `${runHref}${lngParam}`
  });
};

// Migrates the same users as a finished dry run through the usual confirmation page, which counts them again from
// OG CaTH and asks the admin to confirm. Starting the run here would skip that check
const postHandler = async (req: Request, res: Response) => {
  const lngParam = res.locals.locale === "cy" ? "?lng=cy" : "";
  const runId = getParam(req.params, "runId") ?? "";
  // Only a redirect: the confirmation page audits the migration it starts
  req.auditMetadata = { shouldLog: false };

  const options = await findMigratableDryRunOptions(runId);
  if (!options) {
    return res.redirect(`/migration-users-run/${encodeURIComponent(runId)}${lngParam}`);
  }

  req.session.migrationUsers = { pendingOptions: options };
  res.redirect(`/migration-users-confirm${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
