import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  checkDryRunGate,
  countReverseUserSelection,
  type DryRunGate,
  describeReverseUserMigrationOptions,
  describeRunStartForAudit,
  isOgCathTargetConfigured,
  migrationEn,
  type ReverseUserMigrationOptions,
  RUN_MODE,
  startReverseUserMigration,
  toRunActor
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-reverse-users-confirm/index";

// No PIP call: the live counts are AI CaTH's, and the would-write figure comes from the dry run that passed the gate
const getHandler = async (req: Request, res: Response) => {
  const options = req.session.migrationReverseUsers?.pendingOptions;
  if (!options || !isOgCathTargetConfigured()) return res.redirect("/migration-reverse-users");

  await renderPage(res, options, await checkDryRunGate(options, new Date()));
};

// The gate is checked again here, because the hour can run out while the page is open. This is the only route to a
// reverse MIGRATE run.
const postHandler = async (req: Request, res: Response) => {
  const options = req.session.migrationReverseUsers?.pendingOptions;
  req.auditMetadata = { shouldLog: false };

  if (!options || req.body?.action !== "confirm" || !isOgCathTargetConfigured()) {
    req.session.migrationReverseUsers = {};
    return res.redirect("/migration-reverse-users");
  }

  const gate = await checkDryRunGate(options, new Date());
  if (gate.kind === "blocked") {
    return renderPage(res, options, gate);
  }

  req.session.migrationReverseUsers = {};
  const result = await startReverseUserMigration({ mode: RUN_MODE.MIGRATE, options, actor: toRunActor(req.user!) });
  if (result.kind === "already-running") {
    return res.redirect("/migration-reverse-users");
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_REVERSE_USERS,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.MIGRATE, { ...options, dryRunId: gate.dryRun.runId })
  };
  res.redirect(`/migration-reverse-users-run/${result.runId}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

async function renderPage(res: Response, options: ReverseUserMigrationOptions, gate: DryRunGate) {
  const counts = await countReverseUserSelection(options);

  res.render(TEMPLATE, {
    ...en,
    selectionRows: toRows([
      [en.selection.recordsSelected, describeReverseUserMigrationOptions(options, migrationEn)],
      [en.selection.users, String(counts.users)],
      [en.selection.subscriptions, String(counts.subscriptions)],
      ...(gate.kind === "ready" ? [[en.selection.wouldWrite, toWouldWrite(gate)] as [string, string]] : [])
    ]),
    isReady: gate.kind === "ready",
    blockedText: gate.kind === "blocked" ? en.gate[gate.reason] : undefined
  });
}

function toWouldWrite(gate: Extract<DryRunGate, { kind: "ready" }>): string {
  const migrated = (recordType: string) => gate.dryRun.tallies.find((tally) => tally.recordType === recordType)?.migrated ?? 0;
  return en.selection.fromDryRun(migrated("USER"), migrated("SUBSCRIPTION"), migrationEn.formatDateTime(gate.dryRun.startedAt), gate.dryRun.startedByEmail);
}

function toRows(rows: [string, string][]) {
  return rows.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}
