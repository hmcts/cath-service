import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findThirdPartyUserById } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const userId = req.query.id as string | undefined;

  if (!userId) {
    return res.redirect("/manage-third-party-users");
  }

  const user = await findThirdPartyUserById(userId);

  if (!user) {
    return res.render("manage-third-party-user/index", {
      ...en,
      errors: [{ text: en.userNotFound }]
    });
  }

  res.render("manage-third-party-user/index", {
    ...en,
    user
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
