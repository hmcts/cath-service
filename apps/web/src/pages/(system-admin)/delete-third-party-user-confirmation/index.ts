import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  AuditLogAction,
  deleteThirdPartyUser,
  findThirdPartyUserById,
  validateThirdPartyUserRadioSelection as validateRadioSelection
} from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

interface DeleteThirdPartyUserSession {
  deleteThirdPartyUser?: {
    userId: string;
    userName: string;
  };
}

const getHandler = async (req: Request, res: Response) => {
  const language = req.query.lng === "cy" ? "cy" : "en";
  const content = language === "cy" ? cy : en;
  const userId = typeof req.query.userId === "string" ? req.query.userId : undefined;

  if (!userId) {
    return res.redirect(`/manage-third-party-users${language === "cy" ? "?lng=cy" : ""}`);
  }

  const user = await findThirdPartyUserById(userId);

  if (!user) {
    return res.render("delete-third-party-user-confirmation/index", {
      ...content,
      errors: [{ text: content.userNotFound }]
    });
  }

  const session = req.session as DeleteThirdPartyUserSession;
  session.deleteThirdPartyUser = {
    userId: user.id,
    userName: user.name
  };

  res.render("delete-third-party-user-confirmation/index", {
    ...content,
    userName: user.name,
    errors: undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const language = req.query.lng === "cy" ? "cy" : "en";
  const content = language === "cy" ? cy : en;
  const session = req.session as DeleteThirdPartyUserSession;

  if (!session.deleteThirdPartyUser) {
    return res.redirect(`/manage-third-party-users${language === "cy" ? "?lng=cy" : ""}`);
  }

  const confirmDelete = req.body.confirmDelete as string | undefined;
  const validationError = validateRadioSelection(confirmDelete);

  if (validationError) {
    return res.render("delete-third-party-user-confirmation/index", {
      ...content,
      userName: session.deleteThirdPartyUser.userName,
      errors: [{ ...validationError, text: content.noRadioSelected }]
    });
  }

  if (confirmDelete === "no") {
    const userId = session.deleteThirdPartyUser.userId;
    delete session.deleteThirdPartyUser;
    return res.redirect(`/manage-third-party-users/view?userId=${userId}${language === "cy" ? "&lng=cy" : ""}`);
  }

  await deleteThirdPartyUser(session.deleteThirdPartyUser.userId);

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.DELETE_THIRD_PARTY_USER,
    entityInfo: `ID: ${session.deleteThirdPartyUser.userId}, Name: ${session.deleteThirdPartyUser.userName}`
  };

  delete session.deleteThirdPartyUser;

  res.redirect(`/delete-third-party-user-success${language === "cy" ? "?lng=cy" : ""}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
