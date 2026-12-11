import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { ParsedLocationData, UploadSessionData } from "@hmcts/system-admin-pages";
import { AuditLogAction, classifyUploadRows, enrichLocationData, parseCsv, upsertLocations, validateLocationData } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getTranslations = (locale: string) => (locale === "cy" ? cy : en);

function saveSession(session: any): Promise<void> {
  return new Promise((resolve, reject) => {
    session.save((err: any) => (err ? reject(err) : resolve()));
  });
}

async function buildPreviewData(data: ParsedLocationData[], page: number) {
  const [enrichedData, outcome] = await Promise.all([enrichLocationData(data), classifyUploadRows(data)]);
  const rows = enrichedData.map((row) => {
    const existingName = outcome.existingNames[row.locationId];
    return { ...row, existingName, isOverwrite: existingName !== undefined };
  });
  const orderedRows = [...rows.filter((row) => row.isOverwrite), ...rows.filter((row) => !row.isOverwrite)];
  const itemsPerPage = 10;
  const totalItems = orderedRows.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const startIndex = (page - 1) * itemsPerPage;
  const paginatedData = orderedRows.slice(startIndex, startIndex + itemsPerPage);

  const paginationItems = [];
  for (let i = 1; i <= totalPages; i++) {
    paginationItems.push({
      number: i,
      href: `/reference-data-upload-summary?page=${i}`,
      current: i === page
    });
  }

  return {
    previewData: paginatedData,
    newCount: outcome.newCount,
    overwriteCount: outcome.overwriteCount,
    pagination: {
      items: paginationItems,
      previous: page > 1 ? { href: `/reference-data-upload-summary?page=${page - 1}` } : undefined,
      next: page < totalPages ? { href: `/reference-data-upload-summary?page=${page + 1}` } : undefined
    },
    showPagination: totalPages > 1
  };
}

const getHandler = async (req: Request, res: Response) => {
  const locale = "en";
  const t = getTranslations(locale);

  const uploadData: UploadSessionData | undefined = req.session.uploadData;

  if (!uploadData) {
    return res.redirect("/reference-data-upload");
  }

  // Convert fileBuffer back to Buffer if it was serialized
  const fileBuffer = Buffer.isBuffer(uploadData.fileBuffer) ? uploadData.fileBuffer : Buffer.from(uploadData.fileBuffer);

  // Parse CSV
  const parseResult = parseCsv(fileBuffer);

  if (!parseResult.success) {
    console.log("Parse errors:", parseResult.errors);
    req.session.uploadErrors = parseResult.errors.map((err) => ({
      text: err,
      href: "#file"
    }));
    delete req.session.uploadData;
    await saveSession(req.session);
    return res.redirect("/reference-data-upload");
  }

  const page = Number.parseInt((req.query.page as string) || "1", 10);
  const preview = await buildPreviewData(parseResult.data, page);

  res.render("reference-data-upload-summary/index", {
    ...t,
    ...preview,
    fileName: uploadData.fileName,
    hasErrors: false,
    locale
  });
};

const postHandler = async (req: Request, res: Response) => {
  const uploadData: UploadSessionData | undefined = req.session.uploadData;

  if (!uploadData) {
    return res.redirect("/reference-data-upload");
  }

  // Convert fileBuffer back to Buffer if it was serialized
  const fileBuffer = Buffer.isBuffer(uploadData.fileBuffer) ? uploadData.fileBuffer : Buffer.from(uploadData.fileBuffer);

  // Re-parse and validate
  const parseResult = parseCsv(fileBuffer);

  if (!parseResult.success) {
    req.session.uploadErrors = parseResult.errors.map((err: string) => ({
      text: err,
      href: "#file"
    }));
    delete req.session.uploadData;
    await saveSession(req.session);
    return res.redirect("/reference-data-upload");
  }

  const validationErrors = await validateLocationData(parseResult.data);

  if (validationErrors.length > 0) {
    const locale = "en";
    const t = getTranslations(locale);
    const preview = await buildPreviewData(parseResult.data, 1);
    return res.render("reference-data-upload-summary/index", {
      ...t,
      ...preview,
      fileName: uploadData.fileName,
      errors: validationErrors,
      hasErrors: true,
      locale
    });
  }

  // Upload to database
  await upsertLocations(parseResult.data);

  // Clear session data
  delete req.session.uploadData;
  await saveSession(req.session);

  // Set audit log flag
  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.REFERENCE_DATA_UPLOAD,
    entityInfo: `File: ${uploadData.fileName}, Records: ${parseResult.data.length}`
  };

  res.redirect("/reference-data-upload-confirmation");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
