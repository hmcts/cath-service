import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationWithDetails } from "@hmcts/location";
import type { LocationMetadataSession } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const isEmpty = (value: string | undefined) => !value || value.trim() === "";
const parseLocationId = (value: string) => Number.parseInt(value.trim(), 10);

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as LocationMetadataSession;

  const errors = session.locationMetadataSearchErrors;
  delete session.locationMetadataSearchErrors;

  res.render("location-metadata-search/index", { ...en, errors });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as LocationMetadataSession;

  const locationIdStr = req.body.locationId as string | undefined;
  const displayValue = req.body["location-search-display"] as string | undefined;

  const redirectWithError = (errorText: string) => {
    session.locationMetadataSearchErrors = [{ text: errorText, href: "#location-search" }];
    return res.redirect("/location-metadata-search");
  };

  const userTypedButDidNotSelect = displayValue && displayValue.trim().length >= 3 && isEmpty(locationIdStr);
  if (userTypedButDidNotSelect) {
    return redirectWithError(en.locationNotFound);
  }

  if (isEmpty(locationIdStr)) {
    return redirectWithError(en.locationNameRequired);
  }

  const locationId = parseLocationId(locationIdStr!);
  if (Number.isNaN(locationId)) {
    return redirectWithError(en.locationNotFound);
  }

  const location = await getLocationWithDetails(locationId);
  if (!location) {
    return redirectWithError(en.locationNotFound);
  }

  session.locationMetadata = {
    locationId: location.locationId,
    locationName: location.name,
    locationWelshName: location.welshName
  };

  res.redirect("/location-metadata-manage");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
