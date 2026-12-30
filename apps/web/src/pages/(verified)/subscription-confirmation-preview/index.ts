import { blockUserAccess, buildVerifiedUserNavigation, requireAuth } from "@hmcts/auth";
import { getLocationById } from "@hmcts/location";
import { Prisma, prisma } from "@hmcts/postgres-prisma";
import {
  createCaseSubscription,
  createSubscriptionListTypes,
  getAllowedListTypeIdsForLocations,
  getAllSubscriptionsByUserId,
  replaceUserSubscriptions
} from "@hmcts/subscriptions";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const PREVIEW_URL = "/subscription-confirmation-preview";
const CONFIRMED_URL = "/subscription-confirmed";

const LANGUAGE_DISPLAY: Record<string, { en: string; cy: string }> = {
  ENGLISH: { en: "English", cy: "Saesneg" },
  WELSH: { en: "Welsh", cy: "Cymraeg" },
  ENGLISH_AND_WELSH: { en: "English and Welsh", cy: "Saesneg a Chymraeg" }
};

async function resolveLocationRows(locationIds: string[], locale: string) {
  const rows = await Promise.all(
    locationIds.map(async (id) => {
      const location = await getLocationById(Number.parseInt(id, 10));
      if (!location) return null;
      return { locationId: id, name: locale === "cy" ? location.welshName : location.name };
    })
  );
  return rows.filter(Boolean) as { locationId: string; name: string }[];
}

async function resolveListTypeNames(listTypeIds: number[], locale: string) {
  const listTypeRecords = await prisma.listType.findMany({
    where: { id: { in: listTypeIds }, isHidden: false }
  });
  return listTypeRecords.map((lt) => ({
    listTypeId: lt.id,
    name: (locale === "cy" ? lt.welshFriendlyName : lt.friendlyName) ?? lt.friendlyName ?? lt.name
  }));
}

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;

  const confirmedLocations = req.session.emailSubscriptions?.confirmedLocations || [];
  const pendingListTypeIds = req.session.emailSubscriptions?.pendingListTypeIds || [];
  const pendingLanguage = req.session.emailSubscriptions?.pendingLanguage;
  const confirmedCaseSubscriptions = req.session.emailSubscriptions?.confirmedCaseSubscriptions || [];

  setVerifiedNavigation(req, res, locale);

  if (confirmedLocations.length === 0) {
    if (confirmedCaseSubscriptions.length > 0) {
      return renderPreview(res, t, { confirmedCaseSubscriptions, locationRows: [], listTypes: [], languageDisplay: t.noLanguageSelected });
    }

    return renderPreview(res, t, {
      confirmedCaseSubscriptions: [],
      locationRows: [],
      listTypes: [],
      languageDisplay: t.noLanguageSelected,
      errors: errorSummary(t, t.errorNoSubscription, "#")
    });
  }

  const locationRows = await resolveLocationRows(confirmedLocations, locale);
  const listTypes = await resolveListTypeNames(pendingListTypeIds, locale);

  renderPreview(res, t, {
    confirmedCaseSubscriptions,
    locationRows,
    listTypes,
    languageDisplay: formatLanguage(pendingLanguage, locale, t),
    pendingLanguage,
    errors: pendingListTypeIds.length === 0 ? errorSummary(t, t.errorNoListType, "#select-list-types-link") : undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const { action, listTypeId, locationId } = req.body;

  if (!req.user?.id) {
    return res.redirect("/sign-in");
  }

  if (action === "remove-location" && locationId) {
    return removeLocation(req, res, locationId);
  }
  if (action === "remove-list-type" && listTypeId) {
    return removeListType(req, res, Number(listTypeId));
  }
  if (action === "remove-case-subscription") {
    return removeCaseSubscription(req, res, Number.parseInt(req.body.caseIndex, 10));
  }
  if (action === "change-version") {
    return res.redirect("/subscription-add-list-language");
  }
  if (action === "confirm") {
    return confirmSubscriptions(req, res, req.user.id, locale);
  }

  res.redirect(PREVIEW_URL);
};

function removeLocation(req: Request, res: Response, locationId: string) {
  const currentLocations = req.session.emailSubscriptions?.confirmedLocations || [];
  const emailSubscriptions = ensureEmailSubscriptions(req);
  const updatedLocations = currentLocations.filter((id: string) => id !== locationId);
  emailSubscriptions.confirmedLocations = updatedLocations;

  if (updatedLocations.length === 0) {
    delete emailSubscriptions.pendingListTypeIds;
    delete emailSubscriptions.pendingLanguage;
  }

  return res.redirect(PREVIEW_URL);
}

function removeListType(req: Request, res: Response, idToRemove: number) {
  const currentIds = req.session.emailSubscriptions?.pendingListTypeIds || [];
  ensureEmailSubscriptions(req).pendingListTypeIds = currentIds.filter((id: number) => id !== idToRemove);

  return res.redirect(PREVIEW_URL);
}

function removeCaseSubscription(req: Request, res: Response, caseIndex: number) {
  const currentCases = req.session.emailSubscriptions?.confirmedCaseSubscriptions || [];
  const emailSubscriptions = ensureEmailSubscriptions(req);

  if (!Number.isNaN(caseIndex)) {
    const updated = [...currentCases];
    updated.splice(caseIndex, 1);
    emailSubscriptions.confirmedCaseSubscriptions = updated;
  }

  return res.redirect(PREVIEW_URL);
}

async function confirmSubscriptions(req: Request, res: Response, userId: string, locale: string) {
  setVerifiedNavigation(req, res, locale);

  const t = locale === "cy" ? cy : en;
  const confirmedLocations = req.session.emailSubscriptions?.confirmedLocations || [];
  const pendingListTypeIds = req.session.emailSubscriptions?.pendingListTypeIds || [];
  const pendingLanguage = req.session.emailSubscriptions?.pendingLanguage;
  const confirmedCaseSubscriptions = req.session.emailSubscriptions?.confirmedCaseSubscriptions || [];

  if (confirmedLocations.length === 0 && confirmedCaseSubscriptions.length > 0) {
    return confirmCaseOnlySubscriptions(req, res, userId, confirmedCaseSubscriptions);
  }

  if (pendingListTypeIds.length === 0 || !pendingLanguage) {
    return renderPreview(res, t, {
      confirmedCaseSubscriptions,
      locationRows: await resolveLocationRows(confirmedLocations, locale),
      listTypes: await resolveListTypeNames(pendingListTypeIds, locale),
      languageDisplay: t.noLanguageSelected,
      errors: errorSummary(t, t.errorNoData, "#")
    });
  }

  const resolvedLocationIds = await resolveExistingLocationIds(confirmedLocations);

  if (resolvedLocationIds.length === 0) {
    return renderPreview(res, t, {
      confirmedCaseSubscriptions,
      locationRows: [],
      listTypes: await resolveListTypeNames(pendingListTypeIds, locale),
      languageDisplay: formatLanguage(pendingLanguage, locale, t),
      errors: errorSummary(t, t.errorNoSubscription, "#")
    });
  }

  const allowedListTypeIds = await getAllowedListTypeIdsForLocations(resolvedLocationIds.map((id: string) => Number.parseInt(id, 10)));
  const validListTypeIds = pendingListTypeIds.filter((id: number) => allowedListTypeIds.includes(id));

  if (validListTypeIds.length === 0) {
    return renderPreview(res, t, {
      confirmedCaseSubscriptions,
      locationRows: await resolveLocationRows(resolvedLocationIds, locale),
      listTypes: [],
      languageDisplay: formatLanguage(pendingLanguage, locale, t),
      errors: errorSummary(t, t.errorNoListType, "#select-list-types-link")
    });
  }

  await createCaseSubscriptions(userId, confirmedCaseSubscriptions);
  await replaceUserSubscriptions(userId, await mergeWithExistingLocationIds(userId, resolvedLocationIds));
  await createSubscriptionListTypes(userId, validListTypeIds, pendingLanguage);

  const emailSubscriptions = ensureEmailSubscriptions(req);
  delete emailSubscriptions.pendingListTypeIds;
  delete emailSubscriptions.pendingLanguage;
  delete emailSubscriptions.confirmedCaseSubscriptions;
  emailSubscriptions.confirmationComplete = true;

  return res.redirect(CONFIRMED_URL);
}

async function confirmCaseOnlySubscriptions(req: Request, res: Response, userId: string, confirmedCaseSubscriptions: CaseSubscriptionDraft[]) {
  await createCaseSubscriptions(userId, confirmedCaseSubscriptions);

  const emailSubscriptions = ensureEmailSubscriptions(req);
  delete emailSubscriptions.confirmedCaseSubscriptions;
  emailSubscriptions.confirmationComplete = true;

  return res.redirect(CONFIRMED_URL);
}

// Sequential on purpose: P2002 means the user is already subscribed and is skipped, but any
// other error must stop the loop at the first failure.
async function createCaseSubscriptions(userId: string, confirmedCaseSubscriptions: CaseSubscriptionDraft[]) {
  for (const sub of confirmedCaseSubscriptions) {
    try {
      await createCaseSubscription(userId, sub.searchType, sub.searchValue, sub.caseName, sub.caseNumber);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
        throw error;
      }
    }
  }
}

async function resolveExistingLocationIds(locationIds: string[]) {
  const ids = await Promise.all(
    locationIds.map(async (id: string) => {
      const location = await getLocationById(Number.parseInt(id, 10));
      return location ? id : null;
    })
  );
  return ids.filter((id): id is string => id !== null);
}

async function mergeWithExistingLocationIds(userId: string, resolvedLocationIds: string[]) {
  const existingSubscriptions = await getAllSubscriptionsByUserId(userId);
  const existingLocationIds = existingSubscriptions
    .filter((sub) => "locationId" in sub && typeof sub.locationId === "number")
    .map((sub) => (sub as { locationId: number }).locationId.toString());
  return [...new Set([...existingLocationIds, ...resolvedLocationIds])];
}

function ensureEmailSubscriptions(req: Request) {
  if (!req.session.emailSubscriptions) {
    req.session.emailSubscriptions = {};
  }
  return req.session.emailSubscriptions;
}

function setVerifiedNavigation(req: Request, res: Response, locale: string) {
  if (!res.locals.navigation) {
    res.locals.navigation = {};
  }
  res.locals.navigation.verifiedItems = buildVerifiedUserNavigation(req.path, locale);
}

function formatLanguage(pendingLanguage: string | undefined, locale: string, t: typeof en | typeof cy) {
  const localeKey = locale === "cy" ? "cy" : "en";
  return pendingLanguage && LANGUAGE_DISPLAY[pendingLanguage] ? LANGUAGE_DISPLAY[pendingLanguage][localeKey] : t.noLanguageSelected;
}

function errorSummary(t: typeof en | typeof cy, text: string, href: string) {
  return { titleText: t.errorSummaryTitle, errorList: [{ text, href }] };
}

function renderPreview(res: Response, t: typeof en | typeof cy, data: PreviewData) {
  return res.render("subscription-confirmation-preview/index", { ...t, ...data });
}

export const GET: RequestHandler[] = [requireAuth(), blockUserAccess(), noStore(), getHandler];
export const POST: RequestHandler[] = [requireAuth(), blockUserAccess(), noStore(), postHandler];

type CaseSubscriptionDraft = NonNullable<NonNullable<Request["session"]["emailSubscriptions"]>["confirmedCaseSubscriptions"]>[number];

interface PreviewData {
  confirmedCaseSubscriptions: CaseSubscriptionDraft[];
  locationRows: { locationId: string; name: string }[];
  listTypes: { listTypeId: number; name: string }[];
  languageDisplay: string;
  pendingLanguage?: string;
  errors?: ReturnType<typeof errorSummary>;
}
