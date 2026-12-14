import { requireRole, USER_ROLES } from "@hmcts/auth";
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

  if (!session.createThirdPartyUser?.createdUserId) {
    return res.redirect("/create-third-party-user");
  }

  const userName = session.createThirdPartyUser.name;

  delete session.createThirdPartyUser;

  res.render("create-third-party-user-success/index", {
    ...en,
    userName
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
