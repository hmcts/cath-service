import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describeRunStartForAudit,
  describeUserMigrationOptions,
  type MigrationLocale,
  migrationCy,
  migrationEn,
  type PreviewUser,
  previewUserMigration,
  RUN_MODE,
  startUserMigration,
  toRunActor
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-users-confirm/index";

const getHandler = async (req: Request, res: Response) => {
  const { t, m, lngParam } = getLocale(res);
  const options = req.session.migrationUsers?.pendingOptions;
  if (!options) return res.redirect(`/migration-users${lngParam}`);

  const preview = await previewUserMigration(options);

  if (preview.kind === "not-configured") return res.redirect(`/migration-users${lngParam}`);

  if ((preview.kind === "not-found" || preview.kind === "ambiguous") && options.scope === "INDIVIDUAL") {
    req.session.migrationUsers = { lookupError: { kind: preview.kind, query: options.query } };
    return res.redirect(`/migration-users${lngParam}`);
  }

  const base = { ...t, en, cy, lngParam, optionsText: describeUserMigrationOptions(options, m) };

  if (preview.kind !== "ready") {
    console.error("Migrate users confirmation could not count OG CaTH users: source unavailable");
    return res.render(TEMPLATE, { ...base, errors: [{ text: m.sourceUnreachable }] });
  }

  res.render(TEMPLATE, {
    ...base,
    selectionRows: toRows([
      [t.selection.usersSelected, base.optionsText],
      [t.selection.users, String(preview.counts.users)],
      [t.selection.subscriptions, String(preview.counts.subscriptions)]
    ]),
    ogUser: preview.user ? toUserView(preview.user, t, m) : undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const { lngParam } = getLocale(res);
  const options = req.session.migrationUsers?.pendingOptions;
  req.auditMetadata = { shouldLog: false };
  req.session.migrationUsers = {};

  if (!options || req.body?.action !== "confirm") {
    return res.redirect(`/migration-users${lngParam}`);
  }

  const result = await startUserMigration({ mode: RUN_MODE.MIGRATE, options, actor: toRunActor(req.user!) });
  if (result.kind === "already-running") {
    return res.redirect(`/migration-users${lngParam}`);
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_USERS,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.MIGRATE, options)
  };
  res.redirect(`/migration-users-run/${result.runId}${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function getLocale(res: Response) {
  const isWelsh = res.locals.locale === "cy";
  return { t: isWelsh ? cy : en, m: isWelsh ? migrationCy : migrationEn, lngParam: isWelsh ? "?lng=cy" : "" };
}

function toUserView(user: PreviewUser, t: Content, m: MigrationLocale) {
  return {
    rows: toRows([
      [t.user.userId, user.userId],
      [t.user.email, user.email],
      [t.user.name, user.name],
      [t.user.role, user.role],
      [t.user.provenance, user.provenance],
      [t.user.lastSignedIn, user.lastSignedInDate ? m.formatDateTime(new Date(user.lastSignedInDate)) : t.user.neverSignedIn]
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

type Content = typeof en | typeof cy;
