import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  checkDryRunGate,
  countReverseUserSelection,
  type DryRunGate,
  describeReverseUserMigrationOptions,
  describeRunStartForAudit,
  isOgCathTargetConfigured,
  type MigrationLocale,
  migrationCy,
  migrationEn,
  type ReverseUserMigrationOptions,
  RUN_MODE,
  startReverseUserMigration,
  toRunActor
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-reverse-users-confirm/index";

// No PIP call: the live counts are AI CaTH's, and the would-write figure comes from the dry run that passed the gate
const getHandler = async (req: Request, res: Response) => {
  const { lngParam } = getLocale(res);
  const options = req.session.migrationReverseUsers?.pendingOptions;
  if (!options || !isOgCathTargetConfigured()) return res.redirect(`/migration-reverse-users${lngParam}`);

  await renderPage(res, options, await checkDryRunGate(options, new Date()));
};

// The gate is checked again here, because the hour can run out while the page is open. This is the only route to a
// reverse MIGRATE run.
const postHandler = async (req: Request, res: Response) => {
  const { lngParam } = getLocale(res);
  const options = req.session.migrationReverseUsers?.pendingOptions;
  req.auditMetadata = { shouldLog: false };

  if (!options || req.body?.action !== "confirm" || !isOgCathTargetConfigured()) {
    req.session.migrationReverseUsers = {};
    return res.redirect(`/migration-reverse-users${lngParam}`);
  }

  const gate = await checkDryRunGate(options, new Date());
  if (gate.kind === "blocked") {
    return renderPage(res, options, gate);
  }

  req.session.migrationReverseUsers = {};
  const result = await startReverseUserMigration({ mode: RUN_MODE.MIGRATE, options, actor: toRunActor(req.user!) });
  if (result.kind === "already-running") {
    return res.redirect(`/migration-reverse-users${lngParam}`);
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_REVERSE_USERS,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.MIGRATE, { ...options, dryRunId: gate.dryRun.runId })
  };
  res.redirect(`/migration-reverse-users-run/${result.runId}${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, options: ReverseUserMigrationOptions, gate: DryRunGate) {
  const { t, m, lngParam } = getLocale(res);
  const counts = await countReverseUserSelection(options);

  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    selectionRows: toRows([
      [t.selection.recordsSelected, describeReverseUserMigrationOptions(options, m)],
      [t.selection.users, String(counts.users)],
      [t.selection.subscriptions, String(counts.subscriptions)],
      ...(gate.kind === "ready" ? [[t.selection.wouldWrite, toWouldWrite(gate, t, m)] as [string, string]] : [])
    ]),
    isReady: gate.kind === "ready",
    blockedText: gate.kind === "blocked" ? t.gate[gate.reason] : undefined
  });
}

function toWouldWrite(gate: Extract<DryRunGate, { kind: "ready" }>, t: Content, m: MigrationLocale): string {
  const migrated = (recordType: string) => gate.dryRun.tallies.find((tally) => tally.recordType === recordType)?.migrated ?? 0;
  return t.selection.fromDryRun(migrated("USER"), migrated("SUBSCRIPTION"), m.formatDateTime(gate.dryRun.startedAt), gate.dryRun.startedByEmail);
}

function getLocale(res: Response) {
  const isWelsh = res.locals.locale === "cy";
  return { t: isWelsh ? cy : en, m: isWelsh ? migrationCy : migrationEn, lngParam: isWelsh ? "?lng=cy" : "" };
}

function toRows(rows: [string, string][]) {
  return rows.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}

type Content = typeof en | typeof cy;
