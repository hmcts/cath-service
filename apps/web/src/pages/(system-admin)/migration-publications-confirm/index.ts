import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  describePublicationMigrationOptions,
  describeRunStartForAudit,
  type PreviewPublication,
  type PublicationMigrationLocale,
  payloadSizeToBytes,
  publicationMigrationEn,
  RUN_MODE,
  startPublicationMigration,
  toRunActor
} from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const TEMPLATE = "migration-publications-confirm/index";

// Shows what Start migration counted in OG CaTH, from the session: neither this page nor its reloads
// fetch OG CaTH again
const getHandler = async (req: Request, res: Response) => {
  const pending = req.session.migrationPublications?.pendingConfirmation;
  if (!pending) return res.redirect(`/migration-publications`);

  const { counts, options } = pending;
  const optionsText = describePublicationMigrationOptions(options, publicationMigrationEn);
  res.render(TEMPLATE, {
    ...en,
    optionsText,
    selectionRows: toRows([
      [en.selection.publicationsSelected, optionsText],
      [en.selection.artefacts, String(counts.artefacts)],
      [en.selection.jsonPayloads, String(counts.jsonPayloads)],
      [en.selection.flatFiles, String(counts.flatFiles)],
      [en.selection.payloadSize, publicationMigrationEn.formatSize(payloadSizeToBytes(counts.payloadKb))],
      [en.selection.countedAt, publicationMigrationEn.formatDateTime(new Date(pending.countedAt))]
    ]),
    ogPublication: pending.publication ? toPublicationView(pending.publication) : undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const options = req.session.migrationPublications?.pendingConfirmation?.options;
  req.auditMetadata = { shouldLog: false };
  req.session.migrationPublications = { ...req.session.migrationPublications, pendingConfirmation: undefined };

  if (!options || req.body?.action !== "confirm" || !req.user) {
    return res.redirect(`/migration-publications`);
  }

  const result = await startPublicationMigration({ mode: RUN_MODE.MIGRATE, options, actor: toRunActor(req.user) });
  if (result.kind === "already-running") {
    return res.redirect(`/migration-publications`);
  }

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.MIGRATE_PUBLICATIONS,
    entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.MIGRATE, options)
  };
  res.redirect(`/migration-publications-run/${result.runId}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function toPublicationView(publication: PreviewPublication) {
  const dateTime = (value: string | undefined) => (value ? publicationMigrationEn.formatDateTime(new Date(value)) : en.publication.notSet);
  const sourceSystem =
    publicationMigrationEn.sourceSystems[publication.provenance as keyof PublicationMigrationLocale["sourceSystems"]] ?? publication.provenance;

  return {
    isExpired: publication.isExpired,
    rows: toRows([
      [en.publication.artefactId, publication.artefactId],
      [en.publication.listType, publication.listType],
      [en.publication.locationId, publication.locationId],
      [en.publication.provenance, sourceSystem],
      [en.publication.type, publication.type],
      [en.publication.sensitivity, publication.sensitivity],
      [en.publication.language, publication.language],
      [en.publication.contentDate, publication.contentDate ? publicationMigrationEn.formatDate(publication.contentDate.slice(0, 10)) : en.publication.notSet],
      [en.publication.displayFrom, dateTime(publication.displayFrom)],
      [en.publication.displayTo, dateTime(publication.displayTo)],
      [en.publication.lastReceived, dateTime(publication.lastReceivedDate)]
    ]),
    mappingErrors: publication.mappingErrors.map(({ reason, detail }) => [reasonLabel(reason), detail].filter(Boolean).join(": ")),
    fileRows: [
      [
        { text: en.fileTypes[publication.payload.fileType as keyof Content["fileTypes"]] ?? publication.payload.fileType },
        { text: publication.payload.fileName },
        { text: publicationMigrationEn.formatSize(payloadSizeToBytes(publication.payload.payloadKb)), format: "numeric" }
      ]
    ]
  };
}

// A failure, or why the publication is left out on purpose
function reasonLabel(reason: string): string | undefined {
  const labels: Record<string, string> = { ...publicationMigrationEn.failureReasons, ...publicationMigrationEn.skipReasons };
  return labels[reason];
}

function toRows(rows: [string, string][]) {
  return rows.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}

type Content = typeof en;
