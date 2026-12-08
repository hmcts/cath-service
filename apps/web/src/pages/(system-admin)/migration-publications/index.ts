import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  checkForNewPublications,
  describePublicationMigrationOptions,
  describeRunStartForAudit,
  findRecentPublicationRuns,
  getPublicationMigrationSummary,
  isOgTestUploadEnabled,
  isPublicationSourceConfigured,
  type PublicationMigrationLocale,
  type PublicationMigrationSummary,
  type PublicationRunView,
  previewPublicationMigration,
  publicationMigrationCy,
  publicationMigrationEn,
  RUN_MODE,
  recoverStaleRuns,
  SOURCE_SYSTEMS,
  startPublicationMigration,
  toPublicationRunView,
  toRunActor,
  validatePublicationMigrationRequest
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-publications/index";
const ATTENTION_STATUSES = ["FAILED", "COMPLETED_WITH_ERRORS"];
const RUN_PAGE_BY_AREA: Record<string, string> = { PUBLICATIONS: "/migration-publications-run", USERS: "/migration-users-run" };

const getHandler = async (req: Request, res: Response) => {
  await recoverStaleRuns();
  await renderPage(req, res, {});
};

const postHandler = async (req: Request, res: Response) => {
  const { t, p, lngParam } = getLocale(res);
  const action = readAction(req.body?.action);

  if (!isPublicationSourceConfigured()) {
    req.auditMetadata = { shouldLog: false };
    return renderPage(req, res, { data: req.body });
  }

  req.auditMetadata = { action: AUDIT_ACTION_BY_FORM_ACTION[action] };
  const validation = await validatePublicationMigrationRequest(req.body, t.validation);
  if (validation.kind === "invalid") {
    return renderPage(req, res, { errors: validation.errors, fieldErrors: validation.fieldErrors, data: req.body });
  }
  const options = validation.options;

  // Starting a migration is confirmed on the next page, which shows how many records will move. OG CaTH is counted
  // here, once, and the result kept in the session, so the confirmation page and its reloads never fetch it again.
  if (action === "start") {
    const preview = await previewPublicationMigration(options);
    if (preview.kind !== "ready") {
      req.auditMetadata = { shouldLog: false };
      if (preview.kind === "not-found") {
        return renderPage(req, res, {
          errors: [{ text: t.lookupErrors.notFound, href: "#artefactId" }],
          fieldErrors: { artefactId: { text: t.lookupErrors.notFound, highlight: [] } },
          data: req.body
        });
      }
      if (preview.kind === "unavailable") console.error(`Migrate publications could not count OG CaTH publications: reason=${preview.reason}`);
      return renderPage(req, res, { errors: preview.kind === "unavailable" ? [{ text: unavailableText(preview.reason, p) }] : undefined, data: req.body });
    }
    req.session.migrationPublications = {
      ...req.session.migrationPublications,
      pendingConfirmation: { options, countedAt: new Date().toISOString(), counts: preview.counts, publication: preview.publication }
    };
    return res.redirect(`/migration-publications-confirm${lngParam}`);
  }

  if (action === "checkNewData") {
    const check = await checkForNewPublications(options);
    if (check.kind !== "checked") {
      req.auditMetadata = { shouldLog: false };
      if (check.kind === "unavailable") console.error(`Migrate publications Check for new data could not reach OG CaTH: reason=${check.reason}`);
      return renderPage(req, res, { errors: check.kind === "unavailable" ? [{ text: unavailableText(check.reason, p) }] : undefined, data: req.body });
    }
    req.session.migrationPublications = {
      ...req.session.migrationPublications,
      newDataCheck: { checkedAt: new Date().toISOString(), options, counts: check.counts }
    };
    const { counts } = check;
    req.auditMetadata = {
      shouldLog: true,
      action: AuditLogAction.MIGRATE_PUBLICATIONS_CHECK_NEW_DATA,
      entityInfo: [
        describePublicationMigrationOptions(options, publicationMigrationEn),
        `Selected: ${counts.selected}; Not in AI CaTH: ${counts.notInAiCath}; Newer in OG CaTH: ${counts.newerInOgCath}; Already in AI CaTH: ${counts.alreadyInAiCath}; Cannot be mapped: ${counts.cannotBeMapped}`
      ].join("; ")
    };
    return res.redirect(`/migration-publications${lngParam}`);
  }

  if (!req.user) return res.redirect(`/migration-publications${lngParam}`);
  const result = await startPublicationMigration({ mode: RUN_MODE.DRY_RUN, options, actor: toRunActor(req.user) });
  if (result.kind === "already-running") {
    req.auditMetadata = { shouldLog: false };
    return res.redirect(`/migration-publications${lngParam}`);
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_PUBLICATIONS_DRY_RUN,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.DRY_RUN, options)
  };
  res.redirect(`/migration-publications-run/${result.runId}${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

const AUDIT_ACTION_BY_FORM_ACTION: Record<FormAction, AuditLogAction> = {
  dryRun: AuditLogAction.MIGRATE_PUBLICATIONS_DRY_RUN,
  start: AuditLogAction.MIGRATE_PUBLICATIONS,
  checkNewData: AuditLogAction.MIGRATE_PUBLICATIONS_CHECK_NEW_DATA
};

// Dry run is the default, so a form submitted with Enter, or without an action, changes nothing
function readAction(value: unknown): FormAction {
  return value === "start" || value === "checkNewData" ? value : "dryRun";
}

async function renderPage(req: Request, res: Response, state: PageState) {
  const { t, p, lngParam } = getLocale(res);
  const [summary, runs] = await Promise.all([getPublicationMigrationSummary(), findRecentPublicationRuns()]);
  const activeRun = summary.activeRun;
  const runPage = activeRun ? RUN_PAGE_BY_AREA[activeRun.area] : undefined;

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    isConfigured: isPublicationSourceConfigured(),
    isOgTestUploadEnabled: isOgTestUploadEnabled(),
    notConfiguredText: p.notConfigured,
    activeRun: activeRun
      ? {
          text: p.alreadyRunning(
            p.areas[activeRun.area as keyof PublicationMigrationLocale["areas"]] ?? activeRun.area,
            activeRun.startedByEmail,
            p.formatDateTime(activeRun.startedAt)
          ),
          href: runPage ? `${runPage}/${activeRun.runId}${lngParam}` : undefined
        }
      : undefined,
    ...toSummaryView(summary, req.session.migrationPublications?.newDataCheck, t, p),
    latestRunBanner: toLatestRunBanner(summary, t, p, lngParam),
    scopeLabels: p.scopes,
    sourceSystemItems: SOURCE_SYSTEMS.map((system) => ({ value: system, text: p.sourceSystems[system] })),
    history: runs.map((run) => toHistoryRow(toPublicationRunView(run, p), t, lngParam)),
    errors: state.errors,
    fieldErrors: state.fieldErrors ?? {},
    data: toFormData(state.data ?? {})
  });
}

function getLocale(res: Response) {
  const isWelsh = res.locals.locale === "cy";
  return { t: isWelsh ? cy : en, p: isWelsh ? publicationMigrationCy : publicationMigrationEn, lngParam: isWelsh ? "?lng=cy" : "" };
}

// A non-field error: the error summary has no link for it
function unavailableText(reason: "timeout" | "unreachable", p: PublicationMigrationLocale): string {
  return reason === "timeout" ? p.sourceTimedOut : p.sourceUnreachable;
}

// A ticked checkbox posts a string, several post an array; the template wants a list either way. The court search
// is filled again with what was typed, and keeps the chosen court's ID
function toFormData(data: Record<string, unknown>) {
  const systems = data.sourceSystems;
  const locationId = typeof data.locationId === "string" ? data.locationId.trim() : "";
  const isChosen = /^\d+$/.test(locationId);
  return {
    ...data,
    sourceSystems: Array.isArray(systems) ? systems : typeof systems === "string" ? [systems] : [],
    courtLocationId: isChosen ? locationId : "",
    courtText: typeof data["court-display"] === "string" ? data["court-display"] : isChosen ? "" : locationId
  };
}

function toSummaryView(summary: PublicationMigrationSummary, check: NewDataCheck | undefined, t: Content, p: PublicationMigrationLocale) {
  const { ogCath, aiCath, lastRun } = summary;
  const og = (count: number | undefined) => (count === undefined ? t.notCountedYet : String(count));
  const lastRunView = lastRun ? toPublicationRunView(lastRun, p) : undefined;
  const provenances = [...new Set([...Object.keys(ogCath?.byProvenance ?? {}), ...Object.keys(aiCath.byProvenance)])].sort((a, b) => a.localeCompare(b));

  return {
    countRows: [
      [t.counts.artefacts, og(ogCath?.artefacts), String(aiCath.artefacts)],
      [t.counts.flatFiles, og(ogCath?.flatFiles), String(aiCath.flatFiles)],
      [t.counts.publicationFiles, ogCath?.files ? t.filesValue(ogCath.files.count, p.formatSize(ogCath.files.bytes)) : t.notCountedYet, t.notTracked]
    ].map(([label, ogValue, aiValue]) => [{ text: label }, { text: ogValue, format: "numeric" }, { text: aiValue, format: "numeric" }]),
    countsHint: ogCath ? t.ogAsAt(p.formatDateTime(ogCath.asAt)) : t.ogNotCounted,
    breakdownRows: provenances.map((provenance) => [
      { text: p.sourceSystems[provenance as keyof PublicationMigrationLocale["sourceSystems"]] ?? provenance },
      { text: ogCath ? String(ogCath.byProvenance[provenance] ?? 0) : t.notCountedYet, format: "numeric" },
      { text: String(aiCath.byProvenance[provenance] ?? 0), format: "numeric" }
    ]),
    summaryRows: [
      {
        key: t.summary.newData,
        value: check
          ? t.summary.newDataValue(
              check.counts.notInAiCath,
              check.counts.newerInOgCath,
              p.formatDateTime(new Date(check.checkedAt)),
              describePublicationMigrationOptions(check.options, p)
            )
          : t.summary.newDataNotChecked
      },
      {
        key: t.summary.lastRun,
        value: lastRunView
          ? t.summary.lastRunValue(lastRunView.modeText, lastRunView.startedAt, lastRunView.startedByEmail, lastRunView.statusTag.text)
          : t.summary.noRunsYet
      }
    ].map(({ key, value }) => ({ key: { text: key }, value: { text: value } }))
  };
}

// The page alerts on the latest run when it failed or completed with errors
function toLatestRunBanner(summary: PublicationMigrationSummary, t: Content, p: PublicationMigrationLocale, lngParam: string) {
  const run = summary.lastRun;
  if (!run || !ATTENTION_STATUSES.includes(run.status)) return undefined;
  const view = toPublicationRunView(run, p);
  return {
    title: t.latestRunProblem,
    text: [t.latestRunFailed(view.startedAt, view.statusTag.text), view.reasonText].filter(Boolean).join(" "),
    href: `/migration-publications-run/${run.runId}${lngParam}`
  };
}

function toHistoryRow(view: PublicationRunView, t: Content, lngParam: string) {
  const [artefacts, files] = view.tallies;
  return {
    ...view,
    artefactCounts: toCountLines(artefacts, view.isDryRun, t),
    fileCounts: toCountLines(files, view.isDryRun, t),
    href: `/migration-publications-run/${view.runId}${lngParam}`,
    linkLabel: t.historyLabels.viewRunLabel(view.startedAt)
  };
}

function toCountLines(tally: { migrated: number; skipped: number; failed: number }, isDryRun: boolean, t: Content): string[] {
  const labels = isDryRun ? t.dryRunCounts : t.runCounts;
  return [labels.migrated(tally.migrated), labels.skipped(tally.skipped), labels.failed(tally.failed)];
}

type Content = typeof en | typeof cy;
type FormAction = "dryRun" | "start" | "checkNewData";
type NewDataCheck = NonNullable<NonNullable<Request["session"]["migrationPublications"]>["newDataCheck"]>;

interface PageState {
  errors?: { text: string; href?: string }[];
  fieldErrors?: Record<string, { text: string; highlight: string[] }>;
  data?: Record<string, unknown>;
}
