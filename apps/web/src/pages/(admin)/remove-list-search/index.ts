import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getLocationById } from "@hmcts/location";
import { saveSession } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  res.render("remove-list-search/index", {
    pageTitle: en.pageTitle,
    heading: en.heading,
    searchLabel: en.searchLabel,
    searchHint: en.searchHint,
    continueButton: en.continueButton,
    locationId: "",
    locationName: ""
  });
};

const postHandler = async (req: Request, res: Response) => {
  const locationId = req.body.locationId || "";

  if (!locationId) {
    return res.render("remove-list-search/index", {
      pageTitle: en.pageTitle,
      heading: en.heading,
      searchLabel: en.searchLabel,
      searchHint: en.searchHint,
      continueButton: en.continueButton,
      locationId: "",
      locationName: "",
      errors: [
        {
          text: en.errorLocationRequired,
          href: "#locationId"
        }
      ],
      errorSummaryTitle: en.errorSummaryTitle,
      locationError: {
        text: en.errorLocationRequired
      }
    });
  }

  const location = await getLocationById(Number.parseInt(locationId, 10));
  if (!location) {
    return res.status(400).send("Invalid location");
  }

  req.session.removalData = {
    locationId,
    locationName: location.name,
    selectedArtefacts: []
  };

  await saveSession(req.session);

  res.redirect("/remove-list-search-results");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), postHandler];
