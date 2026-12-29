import { requireRole, USER_ROLES } from "@hmcts/auth";
import { parseResendAction } from "@hmcts/publication";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const action = parseResendAction(req.query.action);
  if (!action) {
    return res.redirect("/blob-view-locations");
  }

  const { actions, ...content } = en;

  res.render("blob-view-subscription-resubmit-confirmed/index", {
    ...content,
    ...actions[action]
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
