import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

export const getHandler = async (req: Request, res: Response) => {
  res.render("manage-third-party-subscriber-status-success/index", {
    ...en,
    userId: typeof req.query.userId === "string" ? req.query.userId : ""
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
