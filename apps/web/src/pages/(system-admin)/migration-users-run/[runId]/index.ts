import { requireRole, USER_ROLES } from "@hmcts/auth";
import { type FailureSectionReport, findMigratableDryRunOptions, getUserMigrationRun, migrationEn, toUserRunView } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-users-run/[runId]/index";
const PAGE_SIZE = 50;

const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const reason = typeof req.query.reason === "string" ? req.query.reason : undefined;
  const requestedPage = Number.parseInt(String(req.query.page ?? "1"), 10);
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
    failureSections: report.failureSections.map((section) => toSectionView(section, runHref)),
    failureHeadings: migrationEn.csvHeadings,
    totalFailures: report.totalFailures,
    hasUsersExcel: report.userCount > 0 && !run.isInProgress,
    usersExcelHref: `${runHref}/users`,
    startMigrationAction: runHref,
    csvHref: `${runHref}/failures`,
    refreshHref: runHref
  });
};

// The section ID is the page links' fragment, so the browser lands on the section the admin paged
function toSectionView(section: FailureSectionReport, runHref: string) {
  const id = `failures-${section.reason.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const reasonQuery = `reason=${encodeURIComponent(section.reason)}`;
  const pageHref = (target: number) => `${runHref}?${reasonQuery}&page=${target}#${id}`;

  return {
    id,
    reason: section.reason,
    label: section.label,
    summary: en.sectionSummary(section.total),
    caption: en.sectionCaption(section.label),
    isExpanded: section.isExpanded,
    hasDetail: section.hasDetail,
    rows: section.rows,
    csvHref: `${runHref}/failures?${reasonQuery}`,
    csvHiddenText: en.downloadSectionCsvHidden(section.label),
    pagination:
      section.totalPages > 1
        ? {
            landmarkLabel: en.sectionPaginationLabel(section.label),
            previous: section.page > 1 ? { href: pageHref(section.page - 1), labelText: en.paginationLabels.previous } : undefined,
            next: section.page < section.totalPages ? { href: pageHref(section.page + 1), labelText: en.paginationLabels.next } : undefined,
            items: Array.from({ length: section.totalPages }, (_, index) => ({
              number: index + 1,
              href: pageHref(index + 1),
              current: index + 1 === section.page
            }))
          }
        : undefined
  };
}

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
