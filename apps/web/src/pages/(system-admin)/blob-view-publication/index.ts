import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getArtefactMetadata, getArtefactType, getFlatFileUrl, getJsonContent, getRenderedTemplateUrl } from "@hmcts/publication";
import "@hmcts/web-core";
import { escapeHtml, formatDateTime } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getTranslations = (locale: string) => (locale === "cy" ? cy : en);

const getHandler = async (req: Request, res: Response) => {
  const locale = (req.query.lng === "cy" ? "cy" : "en") as "en" | "cy";
  const t = getTranslations(locale);
  const artefactId = req.query.artefactId as string;

  if (!artefactId) {
    return res.redirect("/blob-view-locations");
  }

  try {
    const metadata = await getArtefactMetadata(artefactId);

    if (!metadata) {
      return renderError(res, t, locale);
    }

    if ((await getArtefactType(artefactId)) === "flat-file") {
      const flatFileUrl = await getFlatFileUrl(artefactId);

      return res.render("blob-view-publication/index", {
        ...t,
        title: t.flatFileHeader,
        header: t.flatFileHeader,
        isFlatFile: true,
        metadata,
        flatFileUrl,
        formatDateTime,
        locale
      });
    }

    const jsonContent = await getJsonContent(artefactId);
    const renderedTemplateUrl = await getRenderedTemplateUrl(artefactId);
    const serialisedJson = jsonContent ? JSON.stringify(jsonContent, null, 2) : null;

    res.render("blob-view-publication/index", {
      ...t,
      title: t.jsonFileHeader,
      header: t.jsonFileHeader,
      isFlatFile: false,
      metadata,
      jsonContent: serialisedJson ? escapeHtml(serialisedJson) : null,
      downloadJsonText: serialisedJson ? t.downloadJson(formatPayloadSize(serialisedJson)) : null,
      downloadUrl: `/blob-view-publication-download?artefactId=${encodeURIComponent(artefactId)}`,
      renderedTemplateUrl,
      formatDateTime,
      locale
    });
  } catch (error) {
    console.error("Error loading publication:", error);
    renderError(res, t, locale);
  }
};

const postHandler = async (req: Request, res: Response) => {
  const artefactId = req.query.artefactId as string;

  if (!artefactId) {
    return res.redirect("/blob-view-locations");
  }

  req.session.resubmissionArtefactId = artefactId;

  return res.redirect(`/blob-view-subscription-resubmit-confirmation?artefactId=${encodeURIComponent(artefactId)}`);
};

function renderError(res: Response, t: typeof en | typeof cy, locale: "en" | "cy") {
  return res.render("blob-view-publication/index", {
    ...t,
    error: t.publicationError,
    locale
  });
}

function formatPayloadSize(serialisedJson: string) {
  return `${(Buffer.byteLength(serialisedJson, "utf-8") / 1024).toFixed(2)}KB`;
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
