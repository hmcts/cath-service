import { getPendingApplications } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  try {
    const applications = await getPendingApplications();

    res.render("media-applications/index", {
      pageTitle: en.pageTitle,
      tableHeaders: en.tableHeaders,
      viewLink: en.viewLink,
      viewLinkHidden: en.viewLinkHidden,
      tableCaption: en.tableCaption,
      noApplications: en.noApplications,
      applications
    });
  } catch (error) {
    console.error("Failed to load pending media applications:", error instanceof Error ? error.message : "unknown error");
    res.render("media-applications/index", {
      pageTitle: en.pageTitle,
      error: en.errorMessages.loadFailed,
      applications: []
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
