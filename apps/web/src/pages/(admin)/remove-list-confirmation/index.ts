import { requireRole, USER_ROLES } from "@hmcts/auth";
import { sendThirdPartyDeletion } from "@hmcts/legacy-third-party-fulfilment";
import { getLocationById } from "@hmcts/location";
import { deleteArtefacts, getArtefactsByIds } from "@hmcts/publication";
import { AuditLogAction, findAllListTypes } from "@hmcts/system-admin-pages";
import { sendPublicationDeletionToThirdParties } from "@hmcts/third-party-subscription-fulfilment";
import { saveSession, trackBackgroundTask } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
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

async function transformArtefactsForDisplay(artefacts: Awaited<ReturnType<typeof getArtefactsByIds>>, locale: "en" | "cy") {
  // Fetch list types from database and create a map for quick lookup
  const listTypes = await findAllListTypes();
  const listTypeMap = new Map(listTypes.map((lt) => [lt.id, lt]));

  return Promise.all(
    artefacts.map(async (artefact) => {
      const listType = listTypeMap.get(artefact.listTypeId);
      let listTypeName = String(artefact.listTypeId);
      if (listType) {
        listTypeName = (locale === "cy" ? listType.welshFriendlyName : listType.friendlyName) || String(artefact.listTypeId);
      }

      const location = await getLocationById(Number.parseInt(artefact.locationId, 10));
      let courtName = artefact.locationId;
      if (location) {
        courtName = locale === "cy" ? location.welshName : location.name;
      }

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
  lang: typeof en | typeof cy,
  locale: "en" | "cy",
  errors?: Array<{ text: string; href: string }>
) {
  const artefacts = await getArtefactsByIds(sessionData.selectedArtefacts);
  const artefactData = await transformArtefactsForDisplay(artefacts, locale);

  return res.render("remove-list-confirmation/index", {
    pageTitle: lang.pageTitle,
    heading: lang.heading,
    tableHeaders: lang.tableHeaders,
    tableCaption: lang.tableCaption,
    radioYes: lang.radioYes,
    radioNo: lang.radioNo,
    continueButton: lang.continueButton,
    artefactData,
    ...(errors && {
      errors,
      errorSummaryTitle: lang.errorSummaryTitle
    })
  });
}

const getHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? cy : en;
  const locale = req.query.lng === "cy" ? "cy" : "en";

  const sessionData = req.session.removalData;
  if (!sessionData?.locationId || !sessionData.selectedArtefacts || sessionData.selectedArtefacts.length === 0) {
    const lng = req.query.lng === "cy" ? "?lng=cy" : "";
    return res.redirect(`/remove-list-search${lng}`);
  }

  return renderConfirmationPage(res, sessionData, lang, locale);
};

const postHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? cy : en;
  const locale = req.query.lng === "cy" ? "cy" : "en";

  const sessionData = req.session.removalData;
  if (!sessionData?.locationId || !sessionData.selectedArtefacts || sessionData.selectedArtefacts.length === 0) {
    const lng = req.query.lng === "cy" ? "?lng=cy" : "";
    return res.redirect(`/remove-list-search${lng}`);
  }

  const confirmation = req.body.confirmation;

  if (!confirmation) {
    return renderConfirmationPage(res, sessionData, lang, locale, [
      {
        text: lang.errorNoSelection,
        href: "#confirmation"
      }
    ]);
  }

  if (confirmation === "no") {
    const lng = req.query.lng === "cy" ? "?lng=cy" : "";
    return res.redirect(`/remove-list-search-results${lng}`);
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

    const lng = req.query.lng === "cy" ? "?lng=cy" : "";
    res.redirect(`/remove-list-success${lng}`);
  } catch (error) {
    console.error("Error deleting artefacts:", error);

    return renderConfirmationPage(res, sessionData, lang, locale, [
      {
        text: "An error occurred while removing content. Please try again later.",
        href: "#"
      }
    ]);
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), postHandler];
