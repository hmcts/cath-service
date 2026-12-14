import { blockUserAccess, buildVerifiedUserNavigation, requireAuth } from "@hmcts/auth";
import { prisma } from "@hmcts/postgres-prisma";
import { getAllowedListTypeIdsForLocations, getAllSubscriptionsByUserId, replaceSubscriptionListTypes } from "@hmcts/subscriptions";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const LANGUAGE_DISPLAY: Record<string, { en: string; cy: string }> = {
  ENGLISH: { en: "English", cy: "Saesneg" },
  WELSH: { en: "Welsh", cy: "Cymraeg" },
  ENGLISH_AND_WELSH: { en: "English and Welsh", cy: "Saesneg a Chymraeg" }
};

async function resolveListTypeNames(listTypeIds: number[], locale: string) {
  const listTypeRecords = await prisma.listType.findMany({
    where: { id: { in: listTypeIds }, isHidden: false }
  });
  return listTypeRecords.map((lt) => ({
    listTypeId: lt.id,
    name: (locale === "cy" ? lt.welshFriendlyName : lt.friendlyName) ?? lt.friendlyName ?? lt.name
  }));
}

// Session ids come from a POST body, so they are re-checked against the user's courts before saving.
// This also drops hidden list types, which getAllowedListTypeIdsForLocations excludes.
async function getAllowedListTypeIdsForUser(userId: string): Promise<number[]> {
  const subscriptions = await getAllSubscriptionsByUserId(userId);
  const locationIds = subscriptions.flatMap((s) => ("locationId" in s && typeof s.locationId === "number" ? [s.locationId] : []));
  return getAllowedListTypeIdsForLocations(locationIds);
}

async function renderPage(req: Request, res: Response, locale: string) {
  const t = locale === "cy" ? cy : en;

  if (!res.locals.navigation) {
    res.locals.navigation = {};
  }
  res.locals.navigation.verifiedItems = buildVerifiedUserNavigation(req.path, locale);

  const pendingListTypeIds = req.session.emailSubscriptions?.pendingListTypeIds || [];
  const pendingLanguage = req.session.emailSubscriptions?.pendingLanguage;

  const listTypes = await resolveListTypeNames(pendingListTypeIds, locale);

  const localeKey = locale === "cy" ? "cy" : "en";
  const languageDisplay = pendingLanguage && LANGUAGE_DISPLAY[pendingLanguage] ? LANGUAGE_DISPLAY[pendingLanguage][localeKey] : t.noLanguageSelected;

  const errors = listTypes.length === 0 ? { titleText: t.errorSummaryTitle, errorList: [{ text: t.errorNoListTypes, href: "#list-types-table" }] } : undefined;

  res.render("subscription-configure-list-preview/index", {
    ...t,
    listTypes,
    languageDisplay,
    pendingLanguage,
    errors
  });
}

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  await renderPage(req, res, locale);
};

const postHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const { action, listTypeId } = req.body;

  if (!req.user?.id) {
    return res.redirect("/sign-in");
  }

  const userId = req.user.id;

  if (action === "remove-list-type" && listTypeId) {
    const currentIds = req.session.emailSubscriptions?.pendingListTypeIds || [];
    const idToRemove = Number(listTypeId);

    if (!req.session.emailSubscriptions) {
      req.session.emailSubscriptions = {};
    }
    req.session.emailSubscriptions.pendingListTypeIds = currentIds.filter((id: number) => id !== idToRemove);

    return res.redirect("/subscription-configure-list-preview");
  }

  if (action === "change-language") {
    return res.redirect("/subscription-configure-list-language");
  }

  if (action === "confirm") {
    const pendingListTypeIds = req.session.emailSubscriptions?.pendingListTypeIds || [];
    const pendingLanguage = req.session.emailSubscriptions?.pendingLanguage;

    if (pendingListTypeIds.length === 0) {
      return renderPage(req, res, locale);
    }

    if (!pendingLanguage) {
      return res.redirect("/subscription-configure-list-language");
    }

    const allowedListTypeIds = await getAllowedListTypeIdsForUser(userId);
    const validListTypeIds = pendingListTypeIds.filter((id: number) => allowedListTypeIds.includes(id));

    if (validListTypeIds.length === 0) {
      return renderPage(req, res, locale);
    }

    await replaceSubscriptionListTypes(userId, validListTypeIds, pendingLanguage);

    if (!req.session.emailSubscriptions) {
      req.session.emailSubscriptions = {};
    }
    delete req.session.emailSubscriptions.pendingListTypeIds;
    delete req.session.emailSubscriptions.pendingLanguage;
    req.session.emailSubscriptions.listUpdateComplete = true;

    return res.redirect("/subscription-configure-list-confirmed");
  }

  res.redirect("/subscription-configure-list-preview");
};

export const GET: RequestHandler[] = [requireAuth(), blockUserAccess(), getHandler];
export const POST: RequestHandler[] = [requireAuth(), blockUserAccess(), postHandler];
