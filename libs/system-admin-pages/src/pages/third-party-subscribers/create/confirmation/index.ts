import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import type { Session } from "express-session";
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

  const createdName = session.thirdPartyCreate?.createdName ?? "";

  delete session.thirdPartyCreate;

  res.render("third-party-subscribers/create/confirmation/index", {
    ...en,
    createdName
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
