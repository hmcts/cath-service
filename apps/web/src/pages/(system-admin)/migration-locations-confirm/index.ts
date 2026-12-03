import { requireRole, USER_ROLES } from "@hmcts/auth";
import { describeRunForAudit, getUsableDryRun, isRunId, type RunOutcome, type RunSummary, runMigration } from "@hmcts/location-migration";
import { AuditLogAction, logAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-locations-confirm/index";
const COUNT_KEYS = ["added", "changed", "idChanged", "removed", "unchanged", "notRemoved"] as const;
const MOVED_KEYS = ["artefacts", "archivedArtefacts", "subscriptions", "locationMetadata"] as const;
const REJECTION_KEY = { "already-running": "alreadyRunning", "stale-dry-run": "staleDryRun" } as const;

const getHandler = async (req: Request, res: Response) => {
  const t = getLocale(res);
  const dryRun = await findUsableDryRun(req.query.dryRunId);
  if (!dryRun) {
    return res.redirect(`/migration-locations${lngParamFor(t)}`);
  }
  renderPage(res, t, dryRun);
};

const postHandler = async (req: Request, res: Response) => {
  const t = getLocale(res);
  // The generic audit middleware would record "Completed successfully" for a failed run too
  req.auditMetadata = { shouldLog: false };

  const dryRunId = req.body?.dryRunId;
  const outcome: RunOutcome = isRunId(dryRunId)
    ? await runMigration(
        { userId: req.user?.id ?? "unknown", email: req.user?.email ?? "unknown", role: req.user?.role, provenance: req.user?.provenance },
        dryRunId
      )
    : { kind: "rejected", reason: "stale-dry-run" };
  await audit(req, outcome);

  if (outcome.kind === "rejected") {
    const dryRun = outcome.reason === "already-running" ? await findUsableDryRun(dryRunId) : null;
    return renderPage(res, t, dryRun, [{ text: t.rejections[REJECTION_KEY[outcome.reason]], href: dryRun ? "#start-migration" : "#return-link" }]);
  }
  res.redirect(`/migration-locations${lngParamFor(t)}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function findUsableDryRun(dryRunId: unknown): Promise<RunSummary | null> {
  return isRunId(dryRunId) ? getUsableDryRun(dryRunId) : null;
}

function renderPage(res: Response, t: Locale, dryRun: RunSummary | null, errors?: { text: string; href: string }[]) {
  const lngParam = lngParamFor(t);
  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    errors,
    dryRunId: dryRun?.id ?? null,
    countRows: dryRun ? COUNT_KEYS.map((key) => summaryRow(t.counts[key], dryRun.counts?.[key] ?? 0)) : [],
    movedRows: dryRun ? MOVED_KEYS.map((key) => summaryRow(t.moved[key], dryRun.movedRecords?.[key] ?? 0)) : [],
    cancelHref: `/migration-locations${lngParam}`
  });
}

function summaryRow(label: string, value: number) {
  return { key: { text: label }, value: { text: String(value) } };
}

async function audit(req: Request, outcome: RunOutcome): Promise<void> {
  try {
    await logAction({
      userId: req.user?.id || "unknown",
      userEmail: req.user?.email || "unknown",
      userRole: req.user?.role || "SYSTEM_ADMIN",
      userProvenance: req.user?.provenance || "azure-ad",
      action: AuditLogAction.LOCATION_MIGRATION,
      details: describeRunForAudit(outcome)
    });
  } catch (error) {
    console.error("Failed to create location migration audit log entry:", error);
  }
}

function getLocale(res: Response): Locale {
  return res.locals.locale === "cy" ? cy : en;
}

function lngParamFor(t: Locale): string {
  return t === cy ? "?lng=cy" : "";
}

type Locale = typeof en | typeof cy;
