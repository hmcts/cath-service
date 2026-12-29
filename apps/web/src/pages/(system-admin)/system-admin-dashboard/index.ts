import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getUserMessages } from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const user = req.user;
  // Navigation comes from res.locals via authNavigationMiddleware
  // renderInterceptorMiddleware automatically merges res.locals into render options
  const communicationMessages = [...(res.locals.communicationMessages ?? []), ...(await getUserMessages(user, res.locals.locale || "en"))];

  res.render("system-admin-dashboard/index", { ...en, user, communicationMessages });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
