import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

export const getHandler = async (_req: Request, res: Response) => {
  res.render("manage-third-party-subscriber-oauth-config-success/index", {
    ...en
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
