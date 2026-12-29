import { requireRole, USER_ROLES } from "@hmcts/auth";
import { deleteSecrets, deleteThirdPartyUser, findThirdPartyUserById } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import { AuditLogAction } from "../../audit-log/logger.js";
import { en } from "./en.js";

function renderDeletePage(res: Response, userId: string, userName: string, errors?: Array<{ text: string; href?: string }>) {
  res.render("delete-third-party-subscriber-confirmation/index", {
    ...en,
    userId,
    userName,
    pageTitle: en.pageTitle(userName),
    errors
  });
}

export const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  const user = await findThirdPartyUserById(id);
  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  renderDeletePage(res, user.id, user.name);
};

export const postHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.userId === "string" ? req.query.userId : "";

  const user = await findThirdPartyUserById(id);
  if (!user) {
    return res.redirect("/manage-third-party-subscribers");
  }

  const confirmDelete = req.body.confirmDelete as string | undefined;

  if (!confirmDelete) {
    return renderDeletePage(res, user.id, user.name, [{ text: en.noRadioSelected, href: "#confirm-delete" }]);
  }

  if (confirmDelete === "no") {
    return res.redirect(`/manage-third-party-subscribers/view?userId=${id}`);
  }

  await deleteSecrets(user.name, id);
  await deleteThirdPartyUser(id);

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.DELETE_THIRD_PARTY_USER,
    entityInfo: `Name: ${user.name}, ID: ${id}`
  };

  res.redirect("/delete-third-party-subscriber-success");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
