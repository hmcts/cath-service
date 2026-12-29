import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  // Validation: require upload confirmation in session
  if (!req.session?.uploadConfirmed) {
    return res.redirect("/manual-upload");
  }

  // Redirect on refresh so the success page is only shown once per upload
  if (req.session.successPageViewed) {
    delete req.session.uploadConfirmed;
    delete req.session.successPageViewed;
    return res.redirect("/manual-upload");
  }

  req.session.successPageViewed = true;

  res.render("manual-upload-confirmation/index", {
    ...en
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
