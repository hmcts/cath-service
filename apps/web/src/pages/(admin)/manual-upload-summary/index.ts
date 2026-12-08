import { randomUUID } from "node:crypto";
import { getManualUpload, LANGUAGE_LABELS, SENSITIVITY_LABELS, saveUploadedFile } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationById } from "@hmcts/location";
import { createArtefact, extractAndStoreArtefactSearch, Provenance, processPublication, updateSourceArtefactId } from "@hmcts/publication";
import { AuditLogAction, findListTypeById } from "@hmcts/system-admin-pages";
import { formatDate, formatDateRange, parseDate, saveSession, trackBackgroundTask } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

async function resolveUploadDisplayNames(uploadData: { locationId: string; listType?: string }, locale: string) {
  const location = await getLocationById(Number.parseInt(uploadData.locationId, 10));
  const courtName = location ? (locale === "cy" ? location.welshName : location.name) : uploadData.locationId;

  const listTypeId = uploadData.listType ? Number.parseInt(uploadData.listType, 10) : null;
  const listType = listTypeId ? await findListTypeById(listTypeId) : null;
  const listTypeName = listType
    ? (locale === "cy" ? listType.welshFriendlyName : listType.shortenedFriendlyName || listType.friendlyName) || listType.name || uploadData.listType
    : uploadData.listType;

  return { courtName, listTypeName };
}

const getHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? cy : en;
  const uploadId = req.query.uploadId as string;

  if (!uploadId) {
    return res.status(400).send("Missing uploadId");
  }

  const uploadData = await getManualUpload(uploadId);

  if (!uploadData) {
    return res.status(404).send("Upload not found");
  }

  const locale = req.query.lng === "cy" ? "cy" : "en";
  const { courtName, listTypeName } = await resolveUploadDisplayNames(uploadData, locale);

  res.render("manual-upload-summary/index", {
    pageTitle: lang.pageTitle,
    heading: lang.heading,
    subHeading: lang.subHeading,
    courtName: lang.courtName,
    file: lang.file,
    listType: lang.listType,
    hearingStartDate: lang.hearingStartDate,
    sensitivity: lang.sensitivity,
    language: lang.language,
    displayFileDates: lang.displayFileDates,
    change: lang.change,
    confirmButton: lang.confirmButton,
    data: {
      courtName,
      file: uploadData.fileName,
      listType: listTypeName,
      hearingStartDate: formatDate(uploadData.hearingStartDate),
      sensitivity: SENSITIVITY_LABELS[uploadData.sensitivity] || uploadData.sensitivity,
      language: LANGUAGE_LABELS[uploadData.language] || uploadData.language,
      displayFileDates: formatDateRange(uploadData.displayFrom, uploadData.displayTo)
    }
  });
};

const postHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? cy : en;
  const uploadId = req.query.uploadId as string;

  if (!uploadId) {
    return res.status(400).send("Missing uploadId");
  }

  try {
    // Retrieve upload data from Redis
    const uploadData = await getManualUpload(uploadId);

    if (!uploadData) {
      return res.status(404).send("Upload not found");
    }

    // Parse date inputs to Date objects
    const contentDate = parseDate(uploadData.hearingStartDate);
    const displayFrom = parseDate(uploadData.displayFrom);
    const displayTo = parseDate(uploadData.displayTo);

    if (!contentDate || !displayFrom || !displayTo) {
      throw new Error("Invalid date format");
    }

    // Determine if file is flat file based on extension (JSON files are structured, others are flat)
    const listTypeId = Number.parseInt(uploadData.listType, 10);
    const isFlatFile = !uploadData.fileName?.endsWith(".json");

    // Store metadata in database (creates new or updates existing)
    const { artefactId, isUpdate } = await createArtefact({
      artefactId: randomUUID(),
      type: "LIST",
      locationId: uploadData.locationId,
      listTypeId,
      contentDate,
      sensitivity: uploadData.sensitivity,
      language: uploadData.language,
      displayFrom,
      displayTo,
      lastReceivedDate: new Date(),
      isFlatFile,
      provenance: Provenance.MANUAL_UPLOAD
    });

    // Save file to blob storage with artefactId as blob name (will overwrite if exists)
    await saveUploadedFile(artefactId, uploadData.fileName, uploadData.file);
    await updateSourceArtefactId(artefactId, uploadData.fileName);

    // Extract and store artefact search data for JSON files
    let jsonData: unknown;
    if (!isFlatFile) {
      try {
        jsonData = JSON.parse(uploadData.file.toString("utf-8"));
        await extractAndStoreArtefactSearch(artefactId, listTypeId, jsonData);
      } catch (error) {
        console.error("[Manual Upload] Failed to extract artefact search data", {
          artefactId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    // Generate PDF and send notifications in the background so the admin is not
    // blocked on Chromium PDF rendering + subscriber emails (which was causing
    // request timeouts / 502s). The artefact metadata, blob file and search data
    // are already persisted synchronously above, so the upload is complete from
    // the user's perspective before this runs. The work is tracked so the pod
    // waits for it on shutdown instead of dropping it.
    const publicationProcessing = processPublication({
      artefactId,
      locationId: uploadData.locationId,
      listTypeId,
      contentDate,
      locale: uploadData.language === "WELSH" ? "cy" : "en",
      jsonData,
      payloadSizeBytes: uploadData.file.length,
      provenance: Provenance.MANUAL_UPLOAD,
      sensitivity: uploadData.sensitivity,
      language: uploadData.language,
      displayFrom,
      displayTo,
      isUpdate,
      logPrefix: "[Manual Upload]"
    }).catch((error) => {
      console.error("[Manual Upload] Background publication processing failed:", {
        artefactId,
        error: error instanceof Error ? error.message : String(error)
      });
    });
    trackBackgroundTask(publicationProcessing, `processPublication artefactId=${artefactId}`);

    // Clear session data
    delete req.session.manualUploadForm;
    delete req.session.manualUploadSubmitted;

    // Set success flag for success page validation
    req.session.uploadConfirmed = true;

    await saveSession(req.session);

    // Get location and list type for audit log
    const location = await getLocationById(Number(uploadData.locationId));
    const listType = await findListTypeById(listTypeId);

    // Set audit log flag
    req.auditMetadata = {
      shouldLog: true,
      action: AuditLogAction.MANUAL_UPLOAD,
      entityInfo: `Court: ${location?.name || uploadData.locationId}, List Type: ${listType?.friendlyName || listTypeId}, File: ${uploadData.fileName}`
    };

    // Redirect to success page with language parameter
    const lng = req.query.lng === "cy" ? "?lng=cy" : "";
    res.redirect(`/manual-upload-confirmation${lng}`);
  } catch (error) {
    console.error("Upload processing error:", error);

    // Keep session data and render error on the same page
    let uploadData: Awaited<ReturnType<typeof getManualUpload>> = null;
    try {
      uploadData = await getManualUpload(uploadId);
    } catch (redisError) {
      console.error("Failed to retrieve upload data after error:", redisError);
    }

    if (!uploadData) {
      return res.status(500).send("Error processing upload");
    }

    const locale = req.query.lng === "cy" ? "cy" : "en";
    const { courtName, listTypeName } = await resolveUploadDisplayNames(uploadData, locale);

    return res.render("manual-upload-summary/index", {
      pageTitle: lang.pageTitle,
      heading: lang.heading,
      subHeading: lang.subHeading,
      courtName: lang.courtName,
      file: lang.file,
      listType: lang.listType,
      hearingStartDate: lang.hearingStartDate,
      sensitivity: lang.sensitivity,
      language: lang.language,
      displayFileDates: lang.displayFileDates,
      change: lang.change,
      confirmButton: lang.confirmButton,
      data: {
        courtName,
        file: uploadData.fileName,
        listType: listTypeName,
        hearingStartDate: formatDate(uploadData.hearingStartDate),
        sensitivity: SENSITIVITY_LABELS[uploadData.sensitivity] || uploadData.sensitivity,
        language: LANGUAGE_LABELS[uploadData.language] || uploadData.language,
        displayFileDates: formatDateRange(uploadData.displayFrom, uploadData.displayTo)
      },
      errors: [{ text: "We could not process your upload. Please try again.", href: "#" }]
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), postHandler];
