import { randomUUID } from "node:crypto";
import "@hmcts/administrative-court-daily-cause-list"; // Register admin court converters (20-23)
import "@hmcts/sscs-daily-hearing-list"; // Register SSCS converters (28-35)
import { getNonStrategicUpload, LANGUAGE_LABELS, SENSITIVITY_LABELS, saveUploadedFile } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import { en } from "./en.js";
import "@hmcts/care-standards-tribunal-weekly-hearing-list"; // Register CST converter (9)
import "@hmcts/business-and-property-division-rolls-building-daily-cause-list"; // Register Business and Property Division Rolls Building converter
import "@hmcts/interim-applications-daily-cause-list"; // Register Interim Applications converter
import "@hmcts/court-of-appeal-civil-daily-cause-list"; // Register civil appeal converter (19)
import { getLocationById } from "@hmcts/location";
import "@hmcts/london-administrative-court-daily-cause-list"; // Register London admin converter (18)
import { createArtefact, extractAndStoreArtefactSearch, Provenance, processPublication, updateSourceArtefactId } from "@hmcts/publication";
import { AuditLogAction, findListTypeById } from "@hmcts/system-admin-pages";
import { formatDate, formatDateRange, parseDate, saveSession, trackBackgroundTask } from "@hmcts/web-core";
import "@hmcts/rcj-standard-daily-cause-list"; // Register RCJ standard converters (10-17)
import type { Request, RequestHandler, Response } from "express";

const SUMMARY_TEMPLATE = "non-strategic-upload-summary/index";

async function resolveUploadDisplayNames(uploadData: { locationId: string; listType?: string }) {
  const location = await getLocationById(Number.parseInt(uploadData.locationId, 10));
  const courtName = location ? location.name : uploadData.locationId;

  const listTypeId = uploadData.listType ? Number.parseInt(uploadData.listType, 10) : null;
  const listType = listTypeId ? await findListTypeById(listTypeId) : null;
  const listTypeName = listType ? listType.shortenedFriendlyName || listType.friendlyName || listType.name || uploadData.listType : uploadData.listType;

  return { courtName, listTypeName };
}

const getHandler = async (req: Request, res: Response) => {
  const uploadId = req.query.uploadId as string;

  if (!uploadId) {
    return res.status(400).send("Missing uploadId");
  }

  const uploadData = await getNonStrategicUpload(uploadId);

  if (!uploadData) {
    return res.status(404).send("Upload not found");
  }

  res.render(SUMMARY_TEMPLATE, await buildSummaryViewModel(uploadData));
};

const postHandler = async (req: Request, res: Response) => {
  const uploadId = req.query.uploadId as string;

  if (!uploadId) {
    return res.status(400).send("Missing uploadId");
  }

  try {
    const uploadData = await getNonStrategicUpload(uploadId);

    if (!uploadData) {
      return res.status(404).send("Upload not found");
    }

    await publishUpload(req, uploadData);
    res.redirect("/non-strategic-upload-success");
  } catch (error) {
    console.error("Upload processing error:", error);

    // Keep session data and render error on the same page
    const uploadData = await getNonStrategicUpload(uploadId);
    if (!uploadData) {
      return res.status(500).send("Error processing upload");
    }

    return res.render(SUMMARY_TEMPLATE, {
      ...(await buildSummaryViewModel(uploadData)),
      errors: [{ text: en.uploadFailed, href: "#" }]
    });
  }
};

async function buildSummaryViewModel(uploadData: UploadData) {
  const { courtName, listTypeName } = await resolveUploadDisplayNames(uploadData);

  return {
    pageTitle: en.pageTitle,
    heading: en.heading,
    subHeading: en.subHeading,
    courtName: en.courtName,
    file: en.file,
    listType: en.listType,
    hearingStartDate: en.hearingStartDate,
    sensitivity: en.sensitivity,
    language: en.language,
    displayFileDates: en.displayFileDates,
    change: en.change,
    confirmButton: en.confirmButton,
    data: {
      courtName,
      file: uploadData.fileName,
      listType: listTypeName,
      hearingStartDate: formatDate(uploadData.hearingStartDate),
      sensitivity: SENSITIVITY_LABELS[uploadData.sensitivity] || uploadData.sensitivity,
      language: LANGUAGE_LABELS[uploadData.language] || uploadData.language,
      displayFileDates: formatDateRange(uploadData.displayFrom, uploadData.displayTo)
    }
  };
}

async function publishUpload(req: Request, uploadData: UploadData) {
  const contentDate = parseDate(uploadData.hearingStartDate);
  const displayFrom = parseDate(uploadData.displayFrom);
  const displayTo = parseDate(uploadData.displayTo);

  if (!contentDate || !displayFrom || !displayTo) {
    throw new Error("Invalid date format");
  }

  const listTypeId = Number.parseInt(uploadData.listType, 10);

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
    // Non-strategic publications are never flat files
    isFlatFile: false,
    provenance: Provenance.MANUAL_UPLOAD
  });

  const { jsonData, uploadedExcel } = await storeUploadedContent(artefactId, listTypeId, uploadData);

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
    uploadedExcel,
    provenance: Provenance.MANUAL_UPLOAD,
    sensitivity: uploadData.sensitivity,
    language: uploadData.language,
    displayFrom,
    displayTo,
    isUpdate,
    logPrefix: "[Non-Strategic Upload]"
  }).catch((error) => {
    console.error("[Non-Strategic Upload] Background publication processing failed:", {
      artefactId,
      error: errorMessage(error)
    });
  });
  trackBackgroundTask(publicationProcessing, `processPublication artefactId=${artefactId}`);

  delete req.session.nonStrategicUploadForm;
  delete req.session.nonStrategicUploadSubmitted;
  req.session.nonStrategicUploadConfirmed = true;
  await saveSession(req.session);

  const location = await getLocationById(Number(uploadData.locationId));
  const listType = await findListTypeById(listTypeId);

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.NON_STRATEGIC_UPLOAD,
    entityInfo: `Court: ${location?.name || uploadData.locationId}, List Type: ${listType?.friendlyName || listTypeId}, File: ${uploadData.fileName}`
  };
}

async function storeUploadedContent(artefactId: string, listTypeId: number, uploadData: UploadData): Promise<StoredContent> {
  const isExcelFile = !uploadData.fileName?.endsWith(".json");
  const selectedListType = await findListTypeById(listTypeId);

  if (!isExcelFile || !selectedListType?.isNonStrategic) {
    await saveUploadedFile(artefactId, uploadData.fileName, uploadData.file);
    await updateSourceArtefactId(artefactId, uploadData.fileName);
    return { jsonData: parseJson(uploadData.file), uploadedExcel: undefined };
  }

  const { convertExcelForListTypeName, hasConverterForListTypeName } = await import("@hmcts/list-types-common");
  const listTypeName = selectedListType.name;

  if (!listTypeName || !hasConverterForListTypeName(listTypeName)) {
    return { jsonData: undefined, uploadedExcel: undefined };
  }

  // Validation already happened on the upload page
  const jsonData = await convertExcelForListTypeName(listTypeName, uploadData.file);
  // The converted JSON is the stored source of the publication
  await saveUploadedFile(artefactId, artefactId, Buffer.from(JSON.stringify(jsonData)));
  // Track the original uploaded Excel file name, not the synthetic JSON blob name
  await updateSourceArtefactId(artefactId, uploadData.fileName);

  try {
    await extractAndStoreArtefactSearch(artefactId, listTypeId, jsonData);
  } catch (error) {
    console.error("[Non-Strategic Upload] Failed to extract artefact search data from converted Excel", {
      artefactId,
      error: errorMessage(error)
    });
  }

  // The original upload is kept for list types that offer the reformatted upload as their Excel download
  return { jsonData, uploadedExcel: uploadData.file };
}

function parseJson(file: Buffer): unknown {
  try {
    return JSON.parse(file.toString("utf8"));
  } catch {
    return undefined;
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), postHandler];

type UploadData = NonNullable<Awaited<ReturnType<typeof getNonStrategicUpload>>>;

interface StoredContent {
  jsonData: unknown;
  uploadedExcel: Buffer | undefined;
}
