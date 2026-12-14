import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getUserMessages } from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const language = req.query.lng === "cy" ? "cy" : "en";
  const content = language === "cy" ? cy : en;
  const user = req.user;
  // Navigation comes from res.locals via authNavigationMiddleware
  // renderInterceptorMiddleware automatically merges res.locals into render options
  const communicationMessages = [...(res.locals.communicationMessages ?? []), ...(await getUserMessages(user, res.locals.locale || "en"))];

  res.render("system-admin-dashboard/index", { ...content, user, communicationMessages });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
