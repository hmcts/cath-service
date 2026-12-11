import { requireRole, USER_ROLES } from "@hmcts/auth";
import { deleteLocationMetadata } from "@hmcts/location";
import type { LocationMetadataSession } from "@hmcts/system-admin-pages";
import { validateDeleteCourtRadioSelection as validateRadioSelection } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as LocationMetadataSession;

  if (!session.locationMetadata) {
    return res.redirect("/location-metadata-search");
  }

  const { locationName } = session.locationMetadata;

  res.render("location-metadata-delete-confirmation/index", {
    ...en,
    locationName,
    errors: undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as LocationMetadataSession;

  if (!session.locationMetadata) {
    return res.redirect("/location-metadata-search");
  }

  const confirmDelete = req.body.confirmDelete as string | undefined;
  const validationError = validateRadioSelection(confirmDelete);

  if (validationError) {
    const { locationName } = session.locationMetadata;
    return res.render("location-metadata-delete-confirmation/index", {
      ...en,
      locationName,
      errors: [{ ...validationError, text: en.noRadioSelected }]
    });
  }

  if (confirmDelete === "no") {
    return res.redirect("/location-metadata-manage");
  }

  try {
    await deleteLocationMetadata(session.locationMetadata.locationId);
    session.locationMetadata.operation = "deleted";
    res.redirect("/location-metadata-success");
  } catch (error) {
    const { locationName } = session.locationMetadata;
    return res.render("location-metadata-delete-confirmation/index", {
      ...en,
      locationName,
      errors: [{ text: (error as Error).message }]
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
