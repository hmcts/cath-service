import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describePublicationMigrationOptions,
  describeRunStartForAudit,
  type PreviewPublication,
  type PublicationMigrationLocale,
  payloadSizeToBytes,
  publicationMigrationCy,
  publicationMigrationEn,
  RUN_MODE,
  startPublicationMigration,
  toRunActor
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const TEMPLATE = "migration-publications-confirm/index";

// Shows what Start migration counted in OG CaTH, from the session: neither this page nor its reloads (or the Welsh
// toggle) fetch OG CaTH again
const getHandler = async (req: Request, res: Response) => {
  const { t, p, lngParam } = getLocale(res);
  const pending = req.session.migrationPublications?.pendingConfirmation;
  if (!pending) return res.redirect(`/migration-publications${lngParam}`);

  const { counts, options } = pending;
  const optionsText = describePublicationMigrationOptions(options, p);
  res.render(TEMPLATE, {
    ...t,
    en,
    cy,
    lngParam,
    optionsText,
    selectionRows: toRows([
      [t.selection.publicationsSelected, optionsText],
      [t.selection.artefacts, String(counts.artefacts)],
      [t.selection.jsonPayloads, String(counts.jsonPayloads)],
      [t.selection.flatFiles, String(counts.flatFiles)],
      [t.selection.payloadSize, p.formatSize(payloadSizeToBytes(counts.payloadKb))],
      [t.selection.countedAt, p.formatDateTime(new Date(pending.countedAt))]
    ]),
    ogPublication: pending.publication ? toPublicationView(pending.publication, t, p) : undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const { lngParam } = getLocale(res);
  const options = req.session.migrationPublications?.pendingConfirmation?.options;
  req.auditMetadata = { shouldLog: false };
  req.session.migrationPublications = { ...req.session.migrationPublications, pendingConfirmation: undefined };

  if (!options || req.body?.action !== "confirm" || !req.user) {
    return res.redirect(`/migration-publications${lngParam}`);
  }

  const result = await startPublicationMigration({ mode: RUN_MODE.MIGRATE, options, actor: toRunActor(req.user) });
  if (result.kind === "already-running") {
    return res.redirect(`/migration-publications${lngParam}`);
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_PUBLICATIONS,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.MIGRATE, options)
  };
  res.redirect(`/migration-publications-run/${result.runId}${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function getLocale(res: Response) {
  const isWelsh = res.locals.locale === "cy";
  return { t: isWelsh ? cy : en, p: isWelsh ? publicationMigrationCy : publicationMigrationEn, lngParam: isWelsh ? "?lng=cy" : "" };
}

function toPublicationView(publication: PreviewPublication, t: Content, p: PublicationMigrationLocale) {
  const dateTime = (value: string | undefined) => (value ? p.formatDateTime(new Date(value)) : t.publication.notSet);
  const sourceSystem = p.sourceSystems[publication.provenance as keyof PublicationMigrationLocale["sourceSystems"]] ?? publication.provenance;

  return {
    isExpired: publication.isExpired,
    rows: toRows([
      [t.publication.artefactId, publication.artefactId],
      [t.publication.listType, publication.listType],
      [t.publication.locationId, publication.locationId],
      [t.publication.provenance, sourceSystem],
      [t.publication.type, publication.type],
      [t.publication.sensitivity, publication.sensitivity],
      [t.publication.language, publication.language],
      [t.publication.contentDate, publication.contentDate ? p.formatDate(publication.contentDate.slice(0, 10)) : t.publication.notSet],
      [t.publication.displayFrom, dateTime(publication.displayFrom)],
      [t.publication.displayTo, dateTime(publication.displayTo)],
      [t.publication.lastReceived, dateTime(publication.lastReceivedDate)]
    ]),
    mappingErrors: publication.mappingErrors.map(({ reason, detail }) => [reasonLabel(p, reason), detail].filter(Boolean).join(": ")),
    fileRows: [
      [
        { text: t.fileTypes[publication.payload.fileType as keyof Content["fileTypes"]] ?? publication.payload.fileType },
        { text: publication.payload.fileName },
        { text: p.formatSize(payloadSizeToBytes(publication.payload.payloadKb)), format: "numeric" }
      ]
    ]
  };
}

// A failure, or why the publication is left out on purpose
function reasonLabel(p: PublicationMigrationLocale, reason: string): string | undefined {
  const labels: Record<string, string> = { ...p.failureReasons, ...p.skipReasons };
  return labels[reason];
}

function toRows(rows: [string, string][]) {
  return rows.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}

type Content = typeof en | typeof cy;
