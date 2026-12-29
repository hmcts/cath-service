import { requireRole, USER_ROLES } from "@hmcts/auth";
import * as auditLogService from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const id = req.query.id as string | undefined;

  if (!id) {
    return res.status(404).render("errors/404", {
      message: en.entryNotFound
    });
  }

  const log = await auditLogService.getAuditLogById(id);

  if (!log) {
    return res.status(404).render("errors/404", {
      message: en.entryNotFound
    });
  }

  res.render("audit-log-details/index", {
    ...en,
    title: en.detailTitle,
    tableCaption: en.detailTableCaption,
    log,
    userIdLabel: en.detailLabels.userId,
    emailLabel: en.detailLabels.email,
    roleLabel: en.detailLabels.role,
    provenanceLabel: en.detailLabels.provenance,
    actionLabel: en.detailLabels.action,
    detailsLabel: en.detailLabels.details,
    timestampLabel: en.detailLabels.timestamp,
    backToListText: en.backToList,
    backToTopText: en.backToTop,
    scheduledJobLabel: en.scheduledJobLabel,
    notApplicableText: en.notApplicable
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
