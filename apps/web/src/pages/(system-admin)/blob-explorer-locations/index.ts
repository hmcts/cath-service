import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationsWithPublicationCount } from "@hmcts/publication";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  try {
    const locations = await getLocationsWithPublicationCount();

    const tableRows = locations.map((location) => [
      {
        html: `<a href="/blob-explorer-publications?locationId=${location.locationId}" class="govuk-link">${location.locationName}</a>`
      },
      {
        text: location.publicationCount.toString(),
        format: "numeric"
      }
    ]);

    res.render("blob-explorer-locations/index", {
      ...en,
      tableRows
    });
  } catch (error) {
    console.error("Error loading locations:", error);
    res.render("blob-explorer-locations/index", {
      ...en,
      error: en.locationsError,
      tableRows: []
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
