import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findThirdPartyUserById, isThirdPartyUserStatus, THIRD_PARTY_USER_STATUSES, updateThirdPartyUserStatus } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import { AuditLogAction, logAction } from "../../audit-log/logger.js";
import { en } from "./en.js";

export const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  const user = await findThirdPartyUserById(id);
  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  await logStatusView(req, user.name, user.id);

  renderStatusPage(res, user.id, user.status);
};

export const postHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  const user = await findThirdPartyUserById(id);
  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  const status = req.body?.status;
  if (!isThirdPartyUserStatus(status)) {
    return renderStatusPage(res, user.id, undefined, [{ text: en.errorSelectStatus, href: "#status" }]);
  }

  await updateThirdPartyUserStatus(id, status);

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.UPDATE_THIRD_PARTY_SUBSCRIBER_STATUS,
    entityInfo: `Name: ${user.name}, ID: ${id}, Before: ${user.status}, After: ${status}`
  };

  res.redirect(`/manage-third-party-subscriber-status-success?userId=${id}`);
};

async function logStatusView(req: Request, userName: string, userId: string) {
  try {
    await logAction({
      userId: req.user?.id || "unknown",
      userEmail: req.user?.email || "unknown",
      userRole: req.user?.role || "SYSTEM_ADMIN",
      userProvenance: req.user?.provenance || "azure-ad",
      action: AuditLogAction.VIEW_THIRD_PARTY_SUBSCRIBER_STATUS,
      details: `Name: ${userName}, ID: ${userId}`
    });
  } catch (error) {
    console.error("Failed to create view audit log entry:", error);
  }
}

function renderStatusPage(res: Response, userId: string, selectedStatus?: string, errors?: Array<{ text: string; href: string }>) {
  res.render("manage-third-party-subscriber-status/index", {
    ...en,
    userId,
    errors,
    statusItems: THIRD_PARTY_USER_STATUSES.map((value) => ({ value, text: en.statuses[value], selected: value === selectedStatus }))
  });
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
