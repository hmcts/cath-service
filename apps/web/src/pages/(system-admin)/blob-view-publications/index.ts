import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getArtefactSummariesByLocation } from "@hmcts/publication";
import "@hmcts/web-core";
import { escapeHtml, formatDateTime } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getTranslations = (locale: string) => (locale === "cy" ? cy : en);

const getHandler = async (req: Request, res: Response) => {
  const locale = (req.query.lng === "cy" ? "cy" : "en") as "en" | "cy";
  const t = getTranslations(locale);
  const locationId = req.query.locationId as string;

  if (!locationId) {
    return res.redirect("/blob-view-locations");
  }

  try {
    const publications = await getArtefactSummariesByLocation(locationId);

    const tableRows = publications.map((pub) => {
      const path = pub.isFlatFile ? "/blob-view-publication-download" : "/blob-view-publication";
      const encodedArtefactId = encodeURIComponent(pub.artefactId);
      const link = `${path}?artefactId=${encodedArtefactId}`;
      const escapedArtefactId = escapeHtml(pub.artefactId);

      return [
        {
          html: `<a href="${link}" class="govuk-link">${escapedArtefactId}</a>`
        },
        {
          text: pub.listType
        },
        {
          text: formatDateTime(pub.displayFrom)
        },
        {
          text: formatDateTime(pub.displayTo)
        }
      ];
    });

    res.render("blob-view-publications/index", {
      ...t,
      tableRows,
      locationId,
      locale
    });
  } catch (error) {
    console.error("Error loading publications:", error);
    res.render("blob-view-publications/index", {
      ...t,
      error: t.publicationsError,
      tableRows: [],
      locationId,
      locale
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
