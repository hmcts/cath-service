import { requireRole, USER_ROLES } from "@hmcts/auth";
import { AuditLogAction, createThirdPartyUser } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface CreateThirdPartyUserSession {
  createThirdPartyUser?: {
    name: string;
    idempotencyToken: string;
    createdUserId?: string;
  };
}

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as CreateThirdPartyUserSession;

  if (!session.createThirdPartyUser) {
    return res.redirect("/create-third-party-user");
  }

  res.render("create-third-party-user-summary/index", {
    ...en,
    name: session.createThirdPartyUser.name
  });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as CreateThirdPartyUserSession;

  if (!session.createThirdPartyUser) {
    return res.redirect("/create-third-party-user");
  }

  if (session.createThirdPartyUser.createdUserId) {
    return res.redirect("/create-third-party-user-success");
  }

  const user = await createThirdPartyUser(session.createThirdPartyUser.name);

  session.createThirdPartyUser.createdUserId = user.id;

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.CREATE_THIRD_PARTY_USER,
    entityInfo: `ID: ${user.id}, Name: ${user.name}`
  };

  res.redirect("/create-third-party-user-success");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
