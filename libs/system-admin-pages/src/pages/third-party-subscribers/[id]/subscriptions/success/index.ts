import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

export const getHandler = async (_req: Request, res: Response) => {
  res.render("third-party-subscribers/[id]/subscriptions/success/index", {
    ...en
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
