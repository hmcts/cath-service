import { blockUserAccess, buildVerifiedUserNavigation, requireAuth } from "@hmcts/auth";
import { getLocationsByIds } from "@hmcts/location";
import { Prisma } from "@hmcts/postgres-prisma";
import {
  createCaseSubscription,
  deletePendingCaseSubscriptions,
  deletePendingSubscriptions,
  savePendingCaseSubscriptions,
  savePendingSubscriptions
} from "@hmcts/subscriptions";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const PENDING_URL = "/pending-subscriptions";

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;

  mergeConfirmedCaseSubscriptions(req);

  const pendingLocationIds = getPendingLocationIds(req);
  const pendingCaseSubscriptions = req.session.emailSubscriptions?.pendingCaseSubscriptions;

  setVerifiedNavigation(req, res, locale);

  const pendingLocations = await resolvePendingLocations(pendingLocationIds, locale);

  if (pendingCaseSubscriptions?.length) {
    return res.render("pending-subscriptions/index", {
      ...t,
      locations: pendingLocations,
      pendingCaseSubscriptions,
      confirmButton: pendingLocations.length > 0 ? t.confirmButton : t.confirmSubscription
    });
  }

  if (pendingLocationIds.length === 0) {
    return renderAtLeastOneError(res, t);
  }

  const isPlural = pendingLocations.length > 1;
  res.render("pending-subscriptions/index", {
    ...t,
    locations: pendingLocations,
    isPlural,
    confirmButton: isPlural ? t.confirmButtonPlural : t.confirmButton
  });
};

// Unknown actions, and "remove" without a location id, fall through without sending a response.
const postHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const { action, locationId } = req.body;

  if (action === "remove-case") {
    return removeCase(req, res, Number.parseInt(req.body.caseIndex, 10));
  }
  if (action === "remove" && locationId) {
    return removeLocation(req, res, locationId, locale);
  }
  if (action === "confirm") {
    return confirmPending(req, res);
  }
};

// Confirmed cases go first so they win when de-duplicating against pending ones.
function mergeConfirmedCaseSubscriptions(req: Request) {
  const emailSubscriptions = req.session.emailSubscriptions;
  if (!emailSubscriptions?.confirmedCaseSubscriptions?.length) return;

  const merged = [...emailSubscriptions.confirmedCaseSubscriptions, ...(emailSubscriptions.pendingCaseSubscriptions || [])];
  const seen = new Set<string>();
  emailSubscriptions.pendingCaseSubscriptions = merged.filter((sub) => {
    const key = sub.caseNumber ?? `${sub.searchType}:${sub.searchValue}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  delete emailSubscriptions.confirmedCaseSubscriptions;
}

function getPendingLocationIds(req: Request) {
  return [...new Set([...(req.session.emailSubscriptions?.pendingSubscriptions || []), ...(req.session.emailSubscriptions?.confirmedLocations || [])])];
}

async function resolvePendingLocations(pendingLocationIds: string[], locale: string) {
  if (pendingLocationIds.length === 0) return [];

  const locations = await getLocationsByIds(pendingLocationIds.map((id: string) => Number.parseInt(id, 10)));
  return locations.map((location) => ({
    locationId: location.locationId.toString(),
    name: locale === "cy" ? location.welshName : location.name
  }));
}

async function removeCase(req: Request, res: Response, caseIndex: number) {
  const pendingCaseSubscriptions = req.session.emailSubscriptions?.pendingCaseSubscriptions;
  const emailSubscriptions = ensureEmailSubscriptions(req);
  const updated = [...(pendingCaseSubscriptions || [])];
  if (!Number.isNaN(caseIndex)) {
    updated.splice(caseIndex, 1);
  }
  emailSubscriptions.pendingCaseSubscriptions = updated;

  if (req.user?.id) {
    if (updated.length > 0) {
      await savePendingCaseSubscriptions(req.app.locals.redisClient, req.user.id, updated);
    } else {
      await deletePendingCaseSubscriptions(req.app.locals.redisClient, req.user.id);
    }
  }

  return res.redirect(PENDING_URL);
}

async function removeLocation(req: Request, res: Response, locationId: string, locale: string) {
  const pendingLocationIds = getPendingLocationIds(req);
  const pendingCaseSubscriptions = req.session.emailSubscriptions?.pendingCaseSubscriptions;
  const emailSubscriptions = ensureEmailSubscriptions(req);

  const updatedPending = pendingLocationIds.filter((id: string) => id !== locationId);
  emailSubscriptions.pendingSubscriptions = updatedPending;
  emailSubscriptions.confirmedLocations = (emailSubscriptions.confirmedLocations || []).filter((id: string) => id !== locationId);

  if (updatedPending.length > 0) {
    if (req.user?.id) {
      await savePendingSubscriptions(req.app.locals.redisClient, req.user.id, updatedPending);
    }
    return res.redirect(PENDING_URL);
  }

  if (req.user?.id) {
    await deletePendingSubscriptions(req.app.locals.redisClient, req.user.id);
  }

  if (pendingCaseSubscriptions?.length) {
    return res.redirect(PENDING_URL);
  }

  setVerifiedNavigation(req, res, locale);
  return renderAtLeastOneError(res, locale === "cy" ? cy : en);
}

async function confirmPending(req: Request, res: Response) {
  if (!req.user?.id) {
    return res.redirect("/sign-in");
  }

  const userId = req.user.id;
  const pendingLocationIds = getPendingLocationIds(req);
  const pendingCaseSubscriptions = req.session.emailSubscriptions?.pendingCaseSubscriptions;
  const emailSubscriptions = ensureEmailSubscriptions(req);
  const hasLocations = pendingLocationIds.length > 0;

  if (pendingCaseSubscriptions && pendingCaseSubscriptions.length > 0) {
    if (hasLocations) {
      emailSubscriptions.confirmedCaseSubscriptions = pendingCaseSubscriptions;
      delete emailSubscriptions.pendingCaseSubscriptions;
      delete emailSubscriptions.caseSearchResults;
      await deletePendingCaseSubscriptions(req.app.locals.redisClient, userId);

      return confirmLocations(req, res, userId, pendingLocationIds);
    }

    return confirmCaseOnlySubscriptions(req, res, userId, pendingCaseSubscriptions);
  }

  if (hasLocations) {
    return confirmLocations(req, res, userId, pendingLocationIds);
  }

  return res.redirect("/location-name-search");
}

async function confirmLocations(req: Request, res: Response, userId: string, pendingLocationIds: string[]) {
  const emailSubscriptions = ensureEmailSubscriptions(req);
  emailSubscriptions.confirmedLocations = pendingLocationIds;
  delete emailSubscriptions.pendingSubscriptions;

  await deletePendingSubscriptions(req.app.locals.redisClient, userId);

  return res.redirect("/subscription-add-list");
}

async function confirmCaseOnlySubscriptions(req: Request, res: Response, userId: string, pendingCaseSubscriptions: CaseSubscriptionDraft[]) {
  // Sequential on purpose: P2002 means already subscribed and is skipped, any other error stops the loop.
  for (const sub of pendingCaseSubscriptions) {
    try {
      await createCaseSubscription(userId, sub.searchType, sub.searchValue, sub.caseName, sub.caseNumber);
    } catch (error: unknown) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
        throw error;
      }
    }
  }

  const emailSubscriptions = ensureEmailSubscriptions(req);
  delete emailSubscriptions.pendingCaseSubscriptions;
  delete emailSubscriptions.caseSearchResults;

  await deletePendingCaseSubscriptions(req.app.locals.redisClient, userId);

  emailSubscriptions.confirmationComplete = true;
  return res.redirect("/subscription-confirmed");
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

function renderAtLeastOneError(res: Response, t: typeof en | typeof cy) {
  return res.render("pending-subscriptions/index", {
    ...t,
    errors: {
      titleText: t.errorSummaryTitle,
      errorList: [{ text: t.errorAtLeastOne, href: "#" }]
    },
    locations: [],
    showBackToSearch: true
  });
}

export const GET: RequestHandler[] = [requireAuth(), blockUserAccess(), noStore(), getHandler];
export const POST: RequestHandler[] = [requireAuth(), blockUserAccess(), noStore(), postHandler];

type CaseSubscriptionDraft = NonNullable<NonNullable<Request["session"]["emailSubscriptions"]>["pendingCaseSubscriptions"]>[number];
