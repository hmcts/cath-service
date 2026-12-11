import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  // Validation: require upload confirmation in session
  if (!req.session?.nonStrategicUploadConfirmed) {
    return res.redirect("/non-strategic-upload");
  }

  // Redirect on refresh so the success page is only shown once per upload
  if (req.session.nonStrategicSuccessPageViewed) {
    delete req.session.nonStrategicUploadConfirmed;
    delete req.session.nonStrategicSuccessPageViewed;
    return res.redirect("/non-strategic-upload");
  }

  req.session.nonStrategicSuccessPageViewed = true;

  res.render("non-strategic-upload-success/index", {
    ...en
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
