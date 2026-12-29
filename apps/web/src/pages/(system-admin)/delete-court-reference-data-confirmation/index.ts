import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationWithDetails, type LocationDetails } from "@hmcts/location";
import {
  AuditLogAction,
  performLocationDeletion,
  VALIDATION_ERROR_CODES,
  type ValidationResult,
  validateLocationForDeletion,
  validateDeleteCourtRadioSelection as validateRadioSelection
} from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface DeleteCourtSession {
  deleteCourt?: {
    locationId: number;
    name: string;
    welshName: string;
  };
}

function getErrorTextForValidationCode(errorCode: string | undefined): string {
  if (errorCode === VALIDATION_ERROR_CODES.ACTIVE_SUBSCRIPTIONS) {
    return en.activeSubscriptions;
  }
  if (errorCode === VALIDATION_ERROR_CODES.ACTIVE_ARTEFACTS) {
    return en.activeArtefacts;
  }
  return en.locationNotFound;
}

interface DeletionLink {
  href: string;
  text: string;
}

function getDeletionLinkForValidationCode(errorCode: string | undefined): DeletionLink | undefined {
  if (errorCode === VALIDATION_ERROR_CODES.ACTIVE_ARTEFACTS) {
    return { href: "/delete-court-publication-confirmation", text: en.deletePublicationsLinkText };
  }
  if (errorCode === VALIDATION_ERROR_CODES.ACTIVE_SUBSCRIPTIONS) {
    return { href: "/delete-court-subscription-confirmation", text: en.deleteSubscriptionsLinkText };
  }
  return undefined;
}

function renderConfirmationPage(res: Response, location: LocationDetails, errors?: Array<{ text: string; href?: string }>, deletionLink?: DeletionLink) {
  res.render("delete-court-reference-data-confirmation/index", {
    ...en,
    locationName: location.name,
    locationType: "Court",
    jurisdiction: location.subJurisdictions.map((sj) => sj.jurisdictionName).join(", ") || "N/A",
    region: location.regions.map((r) => r.name).join(", ") || "N/A",
    errors,
    deletionLink
  });
}

async function handleRadioValidationError(res: Response, session: DeleteCourtSession, validationError: { href: string }): Promise<void> {
  const location = await getLocationWithDetails(session.deleteCourt!.locationId);
  if (!location) {
    delete session.deleteCourt;
    res.redirect("/delete-court-reference-data");
    return;
  }

  renderConfirmationPage(res, location, [{ ...validationError, text: en.noRadioSelected }]);
}

async function handleLocationValidationError(res: Response, session: DeleteCourtSession, validationResult: ValidationResult): Promise<void> {
  const location = validationResult.location;
  if (!location) {
    delete session.deleteCourt;
    res.redirect("/delete-court-reference-data");
    return;
  }

  const errorText = getErrorTextForValidationCode(validationResult.errorCode);
  const deletionLink = getDeletionLinkForValidationCode(validationResult.errorCode);
  renderConfirmationPage(res, location, [{ text: errorText }], deletionLink);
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
    return await handleRadioValidationError(res, session, validationError);
  }

  if (confirmDelete === "no") {
    delete session.deleteCourt;
    return res.redirect("/delete-court-reference-data");
  }

  const validationResult = await validateLocationForDeletion(session.deleteCourt.locationId);

  if (!validationResult.isValid) {
    return await handleLocationValidationError(res, session, validationResult);
  }

  await performLocationDeletion(session.deleteCourt.locationId, session.deleteCourt.name, req.user?.email ?? "unknown");

  // Set audit log flag
  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.DELETE_COURT,
    entityInfo: `Name: ${session.deleteCourt.name}, Location ID: ${session.deleteCourt.locationId}`
  };

  res.redirect("/delete-court-reference-data-success");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
