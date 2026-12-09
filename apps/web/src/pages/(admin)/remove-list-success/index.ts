import { requireRole, USER_ROLES } from "@hmcts/auth";
import { saveSession } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  if (!req.session.removalSuccess) {
    return res.redirect("/remove-list-search");
  }

  delete req.session.removalSuccess;

  await saveSession(req.session);

  res.render("remove-list-success/index", {
    pageTitle: en.pageTitle,
    heading: en.heading,
    message: en.message,
    nextSteps: en.nextSteps,
    removeAnotherLink: en.removeAnotherLink,
    uploadFileLink: en.uploadFileLink,
    homeLink: en.homeLink
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
