import { requireRole, USER_ROLES } from "@hmcts/auth";
import { type FailureSectionReport, getUserMigrationRun, migrationCy, migrationEn, toUserRunView } from "@hmcts/migration";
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
    failureSections: report.failureSections.map((section) => toSectionView(section, { runHref, lngSuffix, t })),
    failureHeadings: m.csvHeadings,
    totalFailures: report.totalFailures,
    csvHref: `${runHref}/failures${lngParam}`,
    refreshHref: `${runHref}${lngParam}`
  });
};

// The section ID is the page links' fragment, so the browser lands on the section the admin paged
function toSectionView(section: FailureSectionReport, { runHref, lngSuffix, t }: SectionLinks) {
  const id = `failures-${section.reason.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const reasonQuery = `reason=${encodeURIComponent(section.reason)}`;
  const pageHref = (target: number) => `${runHref}?${reasonQuery}&page=${target}${lngSuffix}#${id}`;

  return {
    id,
    reason: section.reason,
    label: section.label,
    summary: t.sectionSummary(section.total),
    caption: t.sectionCaption(section.label),
    isExpanded: section.isExpanded,
    hasDetail: section.hasDetail,
    rows: section.rows,
    csvHref: `${runHref}/failures?${reasonQuery}${lngSuffix}`,
    csvHiddenText: t.downloadSectionCsvHidden(section.label),
    pagination:
      section.totalPages > 1
        ? {
            landmarkLabel: t.sectionPaginationLabel(section.label),
            previous: section.page > 1 ? { href: pageHref(section.page - 1), labelText: t.paginationLabels.previous } : undefined,
            next: section.page < section.totalPages ? { href: pageHref(section.page + 1), labelText: t.paginationLabels.next } : undefined,
            items: Array.from({ length: section.totalPages }, (_, index) => ({
              number: index + 1,
              href: pageHref(index + 1),
              current: index + 1 === section.page
            }))
          }
        : undefined
  };
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];

interface SectionLinks {
  runHref: string;
  lngSuffix: string;
  t: typeof en | typeof cy;
}
