import { CONTAINER, downloadBlob, getBlobProperties } from "@hmcts/azure-blob";
import { getContentType } from "@hmcts/publication";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AccessReason, checkArtefactDataAccess, renderAccessDenied, renderNotFound, sendAccessDenied, sendFileNotFound } from "./publication-access.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_EXTENSIONS: Record<string, string> = { pdf: ".pdf", excel: ".xlsx", xlsx: ".xlsx" };

// Downloads need a signed-in user; the publication's sensitivity is checked by each handler
export const requireListDownloadAccess: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  if (canDownloadLists(req.user)) return next();
  req.session.returnTo = req.originalUrl;
  res.redirect("/sign-in");
};

export function canDownloadLists(user: Request["user"]): boolean {
  return user?.role === "VERIFIED" || user?.role === "SYSTEM_ADMIN";
}

export function isValidArtefactId(artefactId: unknown): artefactId is string {
  return typeof artefactId === "string" && UUID_REGEX.test(artefactId);
}

export async function handleBlobDownload(req: Request, res: Response): Promise<Response> {
  const artefactId = req.query.artefactId as string;
  const type = req.query.type as string;

  if (!isValidArtefactId(artefactId) || !type || !Object.hasOwn(FILE_EXTENSIONS, type)) {
    return res.status(400).json({ error: "Invalid request" });
  }

  const access = await checkArtefactDataAccess(req.user, artefactId);
  if (access.reason === AccessReason.ACCESS_DENIED) {
    return sendAccessDenied(res);
  } else if (!access.allowed) {
    return sendFileNotFound(res);
  }

  const extension = FILE_EXTENSIONS[type];
  const fileName = `${artefactId}${extension}`;
  const fileBuffer = await downloadBlob(fileName, CONTAINER.PUBLICATIONS);

  if (!fileBuffer) {
    return res.status(404).json({ error: "File not found" });
  }

  res.setHeader("Content-Type", getContentType(extension));
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.setHeader("Cache-Control", "private, max-age=0, no-cache, no-store, must-revalidate");

  return res.send(fileBuffer);
}

export async function getAvailableFiles(artefactId: string) {
  const files: { type: string; url: string; sizeLabel: string }[] = [];

  const { pdf: pdfProps, xlsx: excelProps } = await getGeneratedFileProperties(artefactId);

  if (pdfProps) {
    files.push({
      type: "pdf",
      url: `/list-download-files?artefactId=${artefactId}&type=pdf`,
      sizeLabel: formatFileSize(pdfProps.size)
    });
  }

  if (excelProps) {
    files.push({
      type: "xlsx",
      url: `/list-download-files?artefactId=${artefactId}&type=excel`,
      sizeLabel: formatFileSize(excelProps.size)
    });
  }

  return files;
}

export async function hasDownloadableFiles(artefactId: string): Promise<boolean> {
  try {
    const { pdf, xlsx } = await getGeneratedFileProperties(artefactId);
    return !!(pdf || xlsx);
  } catch (error) {
    console.error(`Failed to check downloadable files for artefact ${artefactId}`, error);
    return false;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)}KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)}MB`;
}

export function createListDownloadFilesHandler(en: object, cy: object, downloadFilesKey: string): RequestHandler {
  return async (req: Request, res: Response) => {
    if (req.query.type) {
      return handleBlobDownload(req, res);
    }

    const locale = res.locals.locale || "en";
    const artefactId = req.query.artefactId as string;

    if (!isValidArtefactId(artefactId)) {
      return res.status(400).render("errors/400", { en, cy, locale });
    }

    const access = await checkArtefactDataAccess(req.user, artefactId);
    if (access.reason === AccessReason.ACCESS_DENIED) {
      return renderAccessDenied(res, locale);
    } else if (!access.allowed) {
      return renderNotFound(res, locale, { en, cy });
    }

    const content = locale === "cy" ? cy : en;
    const t = (content as Record<string, unknown>)[downloadFilesKey];
    const files = await getAvailableFiles(artefactId);

    if (files.length === 0) {
      return res.status(404).render("errors/404", { en, cy, locale });
    }

    return res.render("list-download-files/index", {
      en,
      cy,
      t,
      artefactId,
      locale,
      files
    });
  };
}

async function getGeneratedFileProperties(artefactId: string) {
  const [pdf, xlsx] = await Promise.all([
    getBlobProperties(`${artefactId}.pdf`, CONTAINER.PUBLICATIONS),
    getBlobProperties(`${artefactId}.xlsx`, CONTAINER.PUBLICATIONS)
  ]);
  return { pdf, xlsx };
}
