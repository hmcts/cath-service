import { requireRole, USER_ROLES } from "@hmcts/auth";
import { createThirdPartyUser } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import type { Session } from "express-session";
import { AuditLogAction } from "../../../../audit-log/logger.js";
import { en } from "./en.js";

interface ThirdPartyCreateSession extends Session {
  thirdPartyCreate?: {
    name: string;
    createdId?: string;
    createdName?: string;
  };
}

export const getHandler = async (req: Request, res: Response) => {
  const session = req.session as ThirdPartyCreateSession;

  if (!session.thirdPartyCreate?.name) {
    return res.redirect("/third-party-subscribers/create");
  }

  res.render("third-party-subscribers/create/summary/index", {
    ...en,
    name: session.thirdPartyCreate.name,
    changeLinkAriaLabel: en.changeLinkAriaLabel(session.thirdPartyCreate.name)
  });
};

export const postHandler = async (req: Request, res: Response) => {
  const session = req.session as ThirdPartyCreateSession;

  if (!session.thirdPartyCreate?.name) {
    return res.redirect("/third-party-subscribers/create");
  }

  if (session.thirdPartyCreate.createdId) {
    return res.redirect("/third-party-subscribers/create/confirmation");
  }

  const user = await createThirdPartyUser(session.thirdPartyCreate.name);

  session.thirdPartyCreate.createdId = user.id;
  session.thirdPartyCreate.createdName = user.name;

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.CREATE_THIRD_PARTY_USER,
    entityInfo: `Name: ${user.name}`
  };

  res.redirect("/third-party-subscribers/create/confirmation");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
