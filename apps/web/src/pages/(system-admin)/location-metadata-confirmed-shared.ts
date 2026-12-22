import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { LocationMetadataSession } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./location-metadata-create-confirmed/en.js";

const PAGE_TITLE_KEY = { create: "pageTitleCreated", update: "pageTitleUpdated", delete: "pageTitleDeleted" } as const;

// pip confirms each location metadata operation at its own URL; the pages differ only in their title
export function createLocationMetadataConfirmedHandlers(operation: LocationMetadataOperation): { GET: RequestHandler[] } {
  const getHandler = async (req: Request, res: Response) => {
    const session = req.session as LocationMetadataSession;

    delete session.locationMetadata;

    res.render("location-metadata-create-confirmed/index", {
      ...en,
      pageTitle: en[PAGE_TITLE_KEY[operation]]
    });
  };

  return { GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler] };
}

type LocationMetadataOperation = keyof typeof PAGE_TITLE_KEY;
