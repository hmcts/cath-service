import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationWithDetails, type LocationDetails } from "@hmcts/location";
import { AuditLogAction, performLocationPublicationsDeletion, validateDeleteCourtRadioSelection as validateRadioSelection } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface DeleteCourtSession {
  deleteCourt?: {
    locationId: number;
    name: string;
    welshName: string;
  };
}

function renderConfirmationPage(res: Response, location: LocationDetails, errors?: Array<{ text: string; href?: string }>) {
  res.render("delete-court-publication-confirmation/index", {
    ...en,
    locationName: location.name,
    locationType: "Court",
    jurisdiction: location.subJurisdictions.map((sj) => sj.jurisdictionName).join(", ") || "N/A",
    region: location.regions.map((r) => r.name).join(", ") || "N/A",
    errors
  });
}

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as DeleteCourtSession;

  if (!session.deleteCourt) {
    return res.redirect("/delete-court-reference-data");
  }

  const location = await getLocationWithDetails(session.deleteCourt.locationId);
  if (!location) {
    delete session.deleteCourt;
    return res.redirect("/delete-court-reference-data");
  }

  renderConfirmationPage(res, location);
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as DeleteCourtSession;

  if (!session.deleteCourt) {
    return res.redirect("/delete-court-reference-data");
  }

  const confirmDelete = req.body.confirmDelete as string | undefined;
  const validationError = validateRadioSelection(confirmDelete);

  if (validationError) {
    const location = await getLocationWithDetails(session.deleteCourt.locationId);
    if (!location) {
      delete session.deleteCourt;
      return res.redirect("/delete-court-reference-data");
    }
    return renderConfirmationPage(res, location, [{ ...validationError, text: en.noRadioSelected }]);
  }

  if (confirmDelete === "no") {
    return res.redirect("/delete-court-reference-data");
  }

  await performLocationPublicationsDeletion(session.deleteCourt.locationId, session.deleteCourt.name, req.user?.email ?? "unknown");

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.DELETE_COURT_PUBLICATIONS,
    entityInfo: `Name: ${session.deleteCourt.name}, Location ID: ${session.deleteCourt.locationId}`
  };

  res.redirect("/delete-court-publication-success");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
