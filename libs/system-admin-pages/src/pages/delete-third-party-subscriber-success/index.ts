import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

export const getHandler = (_req: Request, res: Response) => {
  res.render("delete-third-party-subscriber-success/index", {
    ...en
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
