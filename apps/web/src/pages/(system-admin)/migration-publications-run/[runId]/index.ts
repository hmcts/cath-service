import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  findMigratablePublicationDryRunOptions,
  getPublicationMigrationRun,
  PUBLICATION_NOTE_KIND,
  type PublicationNoteSectionReport,
  previewPublicationMigration,
  publicationMigrationEn,
  toPublicationRunView
} from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-publications-run/[runId]/index";
const PAGE_SIZE = 50;

const getHandler = async (req: Request, res: Response) => renderRun(req, res);

// Migrate publications, from a dry run that finished without a failure, takes the admin to the same confirmation
// page as Start migration: OG CaTH is counted again for the dry run's options, so the admin sees what it has now
const postHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  req.auditMetadata = { shouldLog: false };

  const options = await findMigratablePublicationDryRunOptions(runId);
  if (!options) return res.redirect(`/migration-publications`);

  const preview = await previewPublicationMigration(options);
  // The Migration > Publications page says when OG CaTH is not configured
  if (preview.kind === "not-configured") return res.redirect(`/migration-publications`);
  if (preview.kind === "not-found") return renderRun(req, res, [{ text: en.lookupNotFound }]);
  if (preview.kind === "unavailable") {
    console.error(`Migrate publications could not count OG CaTH publications: reason=${preview.reason}`);
    return renderRun(req, res, [{ text: preview.reason === "timeout" ? publicationMigrationEn.sourceTimedOut : publicationMigrationEn.sourceUnreachable }]);
  }

  req.session.migrationPublications = {
    ...req.session.migrationPublications,
    pendingConfirmation: { options, countedAt: new Date().toISOString(), counts: preview.counts, publication: preview.publication }
  };
  res.redirect(`/migration-publications-confirm`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderRun(req: Request, res: Response, errors?: { text: string }[]) {
  const runId = getParam(req.params, "runId") ?? "";
  const reason = stringParam(req.query.reason);
  const noteKind = stringParam(req.query.noteKind);
  const noteReason = stringParam(req.query.noteReason);
  const note = noteKind && noteReason ? { kind: noteKind, reason: noteReason, page: pageParam(req.query.notePage) } : undefined;

  const report = await getPublicationMigrationRun(runId, { reason, page: pageParam(req.query.page), note }, PAGE_SIZE, publicationMigrationEn);
  if (!report) {
    return res.status(404).render("errors/404");
  }

  const run = toPublicationRunView(report.run, publicationMigrationEn);
  const runHref = `/migration-publications-run/${run.runId}`;
  const summary = report.sourceSummary;
  const links = { runHref };

  res.render(TEMPLATE, {
    ...en,
    errors,
    run,
    detailRows: toRows([
      [en.details.type, run.modeText],
      [en.details.publicationsSelected, run.optionsText],
      [en.details.started, run.startedAt],
      [en.details.startedBy, run.startedByEmail],
      [en.details.finished, run.finishedAt ?? en.details.notFinished]
    ]),
    bytesRows: toRows([
      [en.bytes.found, summary ? publicationMigrationEn.formatSize(summary.bytes) : en.bytes.notCountedYet],
      [run.isDryRun ? en.bytes.wouldCopy : en.bytes.copied, summary ? publicationMigrationEn.formatSize(summary.bytesCopied) : en.bytes.notCountedYet],
      [en.bytes.checksumOnly, summary ? String(summary.checksumOnlyFiles) : en.bytes.notCountedYet]
    ]),
    failureSections: report.failureSections.map((section) => ({
      ...toSectionView(section, links, {
        idPrefix: "failures",
        pageQuery: (target) => `reason=${encodeURIComponent(section.reason)}&page=${target}`,
        csvQuery: `failures?reason=${encodeURIComponent(section.reason)}`,
        caption: en.sectionCaption,
        paginationLabel: en.sectionPaginationLabel
      }),
      hasDetail: section.hasDetail
    })),
    failureHeadings: publicationMigrationEn.csvHeadings,
    totalFailures: report.totalFailures,
    csvHref: `${runHref}/failures`,
    notMigratedGroup: toNotMigratedGroupView(report.notMigratedSections, report.totalNotMigrated, links),
    publicationsCountText: en.publicationsCount(report.totalPublications, run.isDryRun),
    totalPublications: report.totalPublications,
    publicationsHref: `${runHref}/publications`,
    migrateAction: runHref,
    refreshHref: runHref
  });
}

// A repeated parameter is ignored
function stringParam(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function pageParam(value: unknown): number {
  const page = Number.parseInt(String(value ?? "1"), 10);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function toRows(rows: [string, string][]) {
  return rows.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}

// Not migrated publications always say why (a location, provenance or list type)
function toNotMigratedGroupView(sections: PublicationNoteSectionReport[], total: number, links: SectionLinks) {
  const kind = PUBLICATION_NOTE_KIND.NOT_MIGRATED;
  const content = en.notMigrated;
  const kindQuery = `kind=${kind}`;

  return {
    total,
    countText: content.count(total),
    csvHref: `${links.runHref}/notes?${kindQuery}`,
    sections: sections.map((section) => ({
      ...toSectionView(section, links, {
        idPrefix: "not-migrated",
        pageQuery: (target) => `noteKind=${kind}&noteReason=${encodeURIComponent(section.reason)}&notePage=${target}`,
        csvQuery: `notes?${kindQuery}&reason=${encodeURIComponent(section.reason)}`,
        caption: content.sectionCaption,
        paginationLabel: content.sectionPaginationLabel
      }),
      hasDetail: true
    }))
  };
}

// The section ID is the page links' fragment, so the browser lands on the section the admin paged
function toSectionView<Row>(section: SectionReport<Row>, { runHref }: SectionLinks, group: SectionGroup) {
  const id = `${group.idPrefix}-${section.reason.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const pageHref = (target: number) => `${runHref}?${group.pageQuery(target)}#${id}`;

  return {
    id,
    reason: section.reason,
    label: section.label,
    summary: en.sectionSummary(section.total),
    caption: group.caption(section.label),
    isExpanded: section.isExpanded,
    rows: section.rows,
    csvHref: `${runHref}/${group.csvQuery}`,
    csvHiddenText: en.downloadSectionCsvHidden(section.label),
    pagination:
      section.totalPages > 1
        ? {
            landmarkLabel: group.paginationLabel(section.label),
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

interface SectionLinks {
  runHref: string;
}

interface SectionGroup {
  idPrefix: string;
  pageQuery: (page: number) => string;
  csvQuery: string;
  caption: (label: string) => string;
  paginationLabel: (label: string) => string;
}

interface SectionReport<Row> {
  reason: string;
  label: string;
  total: number;
  page: number;
  totalPages: number;
  isExpanded: boolean;
  rows: Row[];
}
