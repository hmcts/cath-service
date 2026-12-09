import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { LocationMetadataSession } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as LocationMetadataSession;

  const operation = session.locationMetadata?.operation || "created";

  let pageTitle = en.pageTitleCreated;

  if (operation === "updated") {
    pageTitle = en.pageTitleUpdated;
  } else if (operation === "deleted") {
    pageTitle = en.pageTitleDeleted;
  }

  delete session.locationMetadata;

  res.render("location-metadata-success/index", {
    ...en,
    pageTitle
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
