import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getUserMigrationRun, migrationCy, migrationEn, toFailureRows, toUserRunView } from "@hmcts/migration";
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
  const runId = getParam(req.params, "runId") ?? "";
  const requestedPage = Number.parseInt(String(req.query.page ?? "1"), 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const report = await getUserMigrationRun(runId, page, PAGE_SIZE);
  if (!report) {
    return res.status(404).render("errors/404");
  }

  const run = toUserRunView(report.run, m);
  const totalPages = Math.max(1, Math.ceil(report.totalFailures / PAGE_SIZE));
  const runHref = `/migration-users-run/${run.runId}`;
  const pageHref = (target: number) => `${runHref}?page=${target}${isWelsh ? "&lng=cy" : ""}`;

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
    failures: toFailureRows(report, m),
    failureHeadings: m.csvHeadings,
    totalFailures: report.totalFailures,
    csvHref: `${runHref}/failures${lngParam}`,
    refreshHref: `${runHref}${lngParam}`,
    pagination:
      totalPages > 1
        ? {
            previous: page > 1 ? { href: pageHref(page - 1), labelText: t.paginationLabels.previous } : undefined,
            next: page < totalPages ? { href: pageHref(page + 1), labelText: t.paginationLabels.next } : undefined,
            items: Array.from({ length: totalPages }, (_, index) => ({ number: index + 1, href: pageHref(index + 1), current: index + 1 === page }))
          }
        : undefined
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
