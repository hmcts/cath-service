import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  AuditLogAction,
  deleteThirdPartyUser,
  findThirdPartyUserById,
  validateThirdPartyUserRadioSelection as validateRadioSelection
} from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface DeleteThirdPartyUserSession {
  deleteThirdPartyUser?: {
    userId: string;
    userName: string;
  };
}

const getHandler = async (req: Request, res: Response) => {
  const userId = typeof req.query.userId === "string" ? req.query.userId : undefined;

  if (!userId) {
    return res.redirect("/manage-third-party-users");
  }

  const user = await findThirdPartyUserById(userId);

  if (!user) {
    return res.render("delete-third-party-user-confirmation/index", {
      ...en,
      errors: [{ text: en.userNotFound }]
    });
  }

  const session = req.session as DeleteThirdPartyUserSession;
  session.deleteThirdPartyUser = {
    userId: user.id,
    userName: user.name
  };

  res.render("delete-third-party-user-confirmation/index", {
    ...en,
    userName: user.name,
    errors: undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as DeleteThirdPartyUserSession;

  if (!session.deleteThirdPartyUser) {
    return res.redirect("/manage-third-party-users");
  }

  const confirmDelete = req.body.confirmDelete as string | undefined;
  const validationError = validateRadioSelection(confirmDelete);

  if (validationError) {
    return res.render("delete-third-party-user-confirmation/index", {
      ...en,
      userName: session.deleteThirdPartyUser.userName,
      errors: [{ ...validationError, text: en.noRadioSelected }]
    });
  }

  if (confirmDelete === "no") {
    const userId = session.deleteThirdPartyUser.userId;
    delete session.deleteThirdPartyUser;
    return res.redirect(`/manage-third-party-users/view?userId=${userId}`);
  }

  await deleteThirdPartyUser(session.deleteThirdPartyUser.userId);

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.DELETE_THIRD_PARTY_USER,
    entityInfo: `ID: ${session.deleteThirdPartyUser.userId}, Name: ${session.deleteThirdPartyUser.userName}`
  };

  delete session.deleteThirdPartyUser;

  res.redirect("/delete-third-party-user-success");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
