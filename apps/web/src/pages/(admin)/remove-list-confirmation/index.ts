import { requireRole, USER_ROLES } from "@hmcts/auth";
import { sendThirdPartyDeletion } from "@hmcts/legacy-third-party-fulfilment";
import { getLocationById } from "@hmcts/location";
import { deleteArtefacts, getArtefactsByIds } from "@hmcts/publication";
import { AuditLogAction, findAllListTypes } from "@hmcts/system-admin-pages";
import { sendPublicationDeletionToThirdParties } from "@hmcts/third-party-subscription-fulfilment";
import { saveSession, trackBackgroundTask } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const NO_DATE = "—";

function formatDateString(date: Date): string {
  return date.toLocaleDateString("en-GB", { year: "numeric", month: "short", day: "numeric" });
}

// Display dates are optional on publications ingested via the inbound publication API.
function formatOptionalDateString(date: Date | null): string {
  return date ? formatDateString(date) : NO_DATE;
}

function capitalizeFirstLetter(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

async function transformArtefactsForDisplay(artefacts: Awaited<ReturnType<typeof getArtefactsByIds>>) {
  // Fetch list types from database and create a map for quick lookup
  const listTypes = await findAllListTypes();
  const listTypeMap = new Map(listTypes.map((lt) => [lt.id, lt]));

  return Promise.all(
    artefacts.map(async (artefact) => {
      const listType = listTypeMap.get(artefact.listTypeId);
      const listTypeName = listType?.friendlyName || String(artefact.listTypeId);

      const location = await getLocationById(Number.parseInt(artefact.locationId, 10));
      const courtName = location ? location.name : artefact.locationId;

      const displayDates = `${formatOptionalDateString(artefact.displayFrom)} to ${formatOptionalDateString(artefact.displayTo)}`;
      const language = capitalizeFirstLetter(artefact.language);
      const sensitivity = capitalizeFirstLetter(artefact.sensitivity);

      return {
        listType: listTypeName,
        court: courtName,
        contentDate: formatDateString(artefact.contentDate),
        displayDates,
        language,
        sensitivity
      };
    })
  );
}

async function renderConfirmationPage(
  res: Response,
  sessionData: NonNullable<Request["session"]["removalData"]>,
  errors?: Array<{ text: string; href: string }>
) {
  const artefacts = await getArtefactsByIds(sessionData.selectedArtefacts);
  const artefactData = await transformArtefactsForDisplay(artefacts);

  return res.render("remove-list-confirmation/index", {
    pageTitle: en.pageTitle,
    heading: en.heading,
    tableHeaders: en.tableHeaders,
    tableCaption: en.tableCaption,
    radioYes: en.radioYes,
    radioNo: en.radioNo,
    continueButton: en.continueButton,
    artefactData,
    ...(errors && {
      errors,
      errorSummaryTitle: en.errorSummaryTitle
    })
  });
}

const getHandler = async (req: Request, res: Response) => {
  const sessionData = req.session.removalData;
  if (!sessionData?.locationId || !sessionData.selectedArtefacts || sessionData.selectedArtefacts.length === 0) {
    return res.redirect("/remove-list-search");
  }

  return renderConfirmationPage(res, sessionData);
};

const postHandler = async (req: Request, res: Response) => {
  const sessionData = req.session.removalData;
  if (!sessionData?.locationId || !sessionData.selectedArtefacts || sessionData.selectedArtefacts.length === 0) {
    return res.redirect("/remove-list-search");
  }

  const confirmation = req.body.confirmation;

  if (!confirmation) {
    return renderConfirmationPage(res, sessionData, [
      {
        text: en.errorNoSelection,
        href: "#confirmation"
      }
    ]);
  }

  if (confirmation === "no") {
    return res.redirect("/remove-list-search-results");
  }

  try {
    const artefactsToDelete = await getArtefactsByIds(sessionData.selectedArtefacts);

    await deleteArtefacts(sessionData.selectedArtefacts);

    for (const artefact of artefactsToDelete) {
      const thirdPartyDeletion = sendThirdPartyDeletion({
        artefactId: artefact.artefactId,
        sourceArtefactId: artefact.sourceArtefactId ?? null,
        type: artefact.type,
        locationId: artefact.locationId,
        listTypeId: artefact.listTypeId,
        contentDate: artefact.contentDate,
        sensitivity: artefact.sensitivity,
        language: artefact.language,
        displayFrom: artefact.displayFrom,
        displayTo: artefact.displayTo,
        provenance: artefact.provenance
      }).catch((error) => {
        console.error("Third-party deletion push failed:", error);
      });
      trackBackgroundTask(thirdPartyDeletion, `thirdPartyDeletion artefactId=${artefact.artefactId}`);

      const thirdPartyOAuthDeletion = sendPublicationDeletionToThirdParties({
        artefactId: artefact.artefactId,
        listTypeId: artefact.listTypeId,
        sensitivity: artefact.sensitivity
      }).catch((error) => {
        console.error("Third-party OAuth deletion failed:", { artefactId: artefact.artefactId, error: error instanceof Error ? error.message : String(error) });
      });
      trackBackgroundTask(thirdPartyOAuthDeletion, `thirdPartyOAuthDeletion artefactId=${artefact.artefactId}`);
    }

    delete req.session.removalData;
    req.session.removalSuccess = true;

    await saveSession(req.session);

    // Get location name for audit log
    const location = await getLocationById(Number(sessionData.locationId));

    // Set audit log flag
    req.auditMetadata = {
      shouldLog: true,
      action: AuditLogAction.REMOVE_LIST,
      entityInfo: `Court: ${location?.name || sessionData.locationId}, Artefacts removed: ${sessionData.selectedArtefacts.length}`
    };

    res.redirect("/remove-list-success");
  } catch (error) {
    console.error("Error deleting artefacts:", error);

    return renderConfirmationPage(res, sessionData, [
      {
        text: "An error occurred while removing content. Please try again later.",
        href: "#"
      }
    ]);
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), postHandler];
