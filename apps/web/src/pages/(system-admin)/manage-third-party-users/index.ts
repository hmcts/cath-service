import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findAllThirdPartyUsers } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  const users = await findAllThirdPartyUsers();

  res.render("manage-third-party-users/index", {
    ...en,
    users
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
