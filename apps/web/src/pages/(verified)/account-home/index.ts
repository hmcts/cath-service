import { blockUserAccess, buildVerifiedUserNavigation, requireAuth } from "@hmcts/auth";
import { getUserMessages } from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";

  // Build navigation items using centralized navigation builder
  if (!res.locals.navigation) {
    res.locals.navigation = {};
  }
  res.locals.navigation.verifiedItems = buildVerifiedUserNavigation(req.path, locale);

  const communicationMessages = [...(res.locals.communicationMessages ?? []), ...(await getUserMessages(req.user, locale))];

  res.render("account-home/index", { en, cy, showVerifiedBanner: req.query.verified === "true", communicationMessages });
};

export const GET: RequestHandler[] = [requireAuth(), blockUserAccess(), getHandler];
