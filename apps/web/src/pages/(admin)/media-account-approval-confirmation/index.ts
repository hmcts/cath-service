import { getApplicationById } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.applicantId === "string" ? req.query.applicantId : undefined;

  if (!id) {
    return res.status(400).render("errors/400");
  }

  try {
    const application = await getApplicationById(id);

    if (!application) {
      return res.status(404).render("errors/404", {
        error: en.errorMessages.notFound
      });
    }

    res.render("media-account-approval-confirmation/index", {
      pageTitle: en.pageTitle,
      tableHeaders: en.tableHeaders,
      whatHappensNextHeading: en.whatHappensNextHeading,
      whatHappensNextText: en.whatHappensNextText,
      returnLink: en.returnLink,
      application
    });
  } catch (error) {
    console.error("Failed to load media application for approval confirmation:", error instanceof Error ? error.message : "unknown error");
    res.render("media-account-approval-confirmation/index", {
      pageTitle: en.pageTitle,
      error: en.errorMessages.loadFailed,
      application: null
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
