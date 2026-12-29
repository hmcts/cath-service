import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationWithDetails } from "@hmcts/location";
import { validateLocationSelected } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface DeleteCourtSession {
  deleteCourt?: {
    locationId: number;
    name: string;
    welshName: string;
  };
}

const getHandler = async (_req: Request, res: Response) => {
  res.render("delete-court-reference-data/index", {
    ...en,
    errors: undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const locationIdStr = req.body.locationId as string | undefined;

  const validationError = validateLocationSelected(locationIdStr);
  if (validationError) {
    return res.render("delete-court-reference-data/index", {
      ...en,
      errors: [{ ...validationError, text: en.courtNameRequired }]
    });
  }

  const locationId = Number.parseInt(locationIdStr!, 10);
  if (Number.isNaN(locationId)) {
    return res.render("delete-court-reference-data/index", {
      ...en,
      errors: [{ text: en.courtNotFound, href: "#court-search" }]
    });
  }

  const location = await getLocationWithDetails(locationId);
  if (!location) {
    return res.render("delete-court-reference-data/index", {
      ...en,
      errors: [{ text: en.courtNotFound, href: "#court-search" }]
    });
  }

  const session = req.session as DeleteCourtSession;
  session.deleteCourt = {
    locationId: location.locationId,
    name: location.name,
    welshName: location.welshName
  };

  res.redirect("/delete-court-reference-data-confirmation");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
