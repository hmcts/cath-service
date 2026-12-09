import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describeRunStartForAudit,
  describeUserMigrationOptions,
  migrationEn,
  type PreviewUser,
  previewUserMigration,
  RUN_MODE,
  startUserMigration,
  toRunActor
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-users-confirm/index";

const getHandler = async (req: Request, res: Response) => {
  const options = req.session.migrationUsers?.pendingOptions;
  if (!options) return res.redirect("/migration-users");

  const preview = await previewUserMigration(options);

  if (preview.kind === "not-configured") return res.redirect("/migration-users");

  if ((preview.kind === "not-found" || preview.kind === "ambiguous") && options.scope === "INDIVIDUAL") {
    req.session.migrationUsers = { lookupError: { kind: preview.kind, query: options.query } };
    return res.redirect("/migration-users");
  }

  const base = { ...en, optionsText: describeUserMigrationOptions(options, migrationEn) };

  if (preview.kind !== "ready") {
    console.error("Migrate users confirmation could not count OG CaTH users: source unavailable");
    return res.render(TEMPLATE, { ...base, errors: [{ text: migrationEn.sourceUnreachable }] });
  }

  res.render(TEMPLATE, {
    ...base,
    selectionRows: toRows([
      [en.selection.usersSelected, base.optionsText],
      [en.selection.users, String(preview.counts.users)],
      [en.selection.subscriptions, String(preview.counts.subscriptions)]
    ]),
    ogUser: preview.user ? toUserView(preview.user) : undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const options = req.session.migrationUsers?.pendingOptions;
  req.auditMetadata = { shouldLog: false };
  req.session.migrationUsers = {};

  if (!options || req.body?.action !== "confirm") {
    return res.redirect("/migration-users");
  }

  const result = await startUserMigration({ mode: RUN_MODE.MIGRATE, options, actor: toRunActor(req.user!) });
  if (result.kind === "already-running") {
    return res.redirect("/migration-users");
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_USERS,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.MIGRATE, options)
  };
  res.redirect(`/migration-users-run/${result.runId}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function toUserView(user: PreviewUser) {
  return {
    rows: toRows([
      [en.user.userId, user.userId],
      [en.user.email, user.email],
      [en.user.name, user.name],
      [en.user.role, user.role],
      [en.user.provenance, user.provenance],
      [en.user.lastSignedIn, user.lastSignedInDate ? migrationEn.formatDateTime(new Date(user.lastSignedInDate)) : en.user.neverSignedIn]
    ]),
    subscriptionRows: user.subscriptions.map((subscription) => [
      { text: subscription.channel },
      { text: subscription.searchType },
      { text: subscription.searchValue },
      { text: subscription.description }
    ])
  };
}

function toRows(rows: [string, string][]) {
  return rows.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}
