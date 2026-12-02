import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  getPublicationMigrationRun,
  type PublicationFailureSectionReport,
  publicationMigrationCy,
  publicationMigrationEn,
  toPublicationRunView
} from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-publications-run/[runId]/index";
const PAGE_SIZE = 50;

const getHandler = async (req: Request, res: Response) => {
  const isWelsh = res.locals.locale === "cy";
  const t = isWelsh ? cy : en;
  const p = isWelsh ? publicationMigrationCy : publicationMigrationEn;
  const lngParam = isWelsh ? "?lng=cy" : "";
  const lngSuffix = isWelsh ? "&lng=cy" : "";
  const runId = getParam(req.params, "runId") ?? "";
  const reason = typeof req.query.reason === "string" ? req.query.reason : undefined;
  const requestedPage = Number.parseInt(String(req.query.page ?? "1"), 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const report = await getPublicationMigrationRun(runId, { reason, page }, PAGE_SIZE, p);
  if (!report) {
    return res.status(404).render("errors/404");
  }

  const run = toPublicationRunView(report.run, p);
  const runHref = `/migration-publications-run/${run.runId}`;
  const summary = report.sourceSummary;

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    run,
    detailRows: toRows([
      [t.details.type, run.modeText],
      [t.details.publicationsSelected, run.optionsText],
      [t.details.started, run.startedAt],
      [t.details.startedBy, run.startedByEmail],
      [t.details.finished, run.finishedAt ?? t.details.notFinished]
    ]),
    bytesRows: toRows([
      [t.bytes.found, summary ? p.formatSize(summary.bytes) : t.bytes.notCountedYet],
      [run.isDryRun ? t.bytes.wouldCopy : t.bytes.copied, summary ? p.formatSize(summary.bytesCopied) : t.bytes.notCountedYet],
      [t.bytes.checksumOnly, summary ? String(summary.checksumOnlyFiles) : t.bytes.notCountedYet]
    ]),
    failureSections: report.failureSections.map((section) => toSectionView(section, { runHref, lngSuffix, t })),
    failureHeadings: p.csvHeadings,
    totalFailures: report.totalFailures,
    csvHref: `${runHref}/failures${lngParam}`,
    refreshHref: `${runHref}${lngParam}`
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];

function toRows(rows: [string, string][]) {
  return rows.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}

// The section ID is the page links' fragment, so the browser lands on the section the admin paged
function toSectionView(section: PublicationFailureSectionReport, { runHref, lngSuffix, t }: SectionLinks) {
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

interface SectionLinks {
  runHref: string;
  lngSuffix: string;
  t: typeof en | typeof cy;
}
