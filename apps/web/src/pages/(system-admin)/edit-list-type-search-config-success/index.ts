import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  res.render("edit-list-type-search-config-success/index", {
    pageTitle: en.pageTitle,
    heading: en.heading,
    body: en.body,
    returnLink: en.returnLink
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
