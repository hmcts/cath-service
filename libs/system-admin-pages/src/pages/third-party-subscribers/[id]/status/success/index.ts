import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

export const getHandler = async (req: Request, res: Response) => {
  res.render("third-party-subscribers/[id]/status/success/index", {
    ...en,
    userId: req.params.id as string
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
