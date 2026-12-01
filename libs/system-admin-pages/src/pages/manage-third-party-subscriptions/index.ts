import { requireRole, USER_ROLES } from "@hmcts/auth";
import { prisma } from "@hmcts/postgres-prisma";
import { findThirdPartyUserById, updateThirdPartySubscriptions } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import type { Session } from "express-session";
import { AuditLogAction } from "../../audit-log/logger.js";
import { isFeatureEnabled } from "../../feature-flags/launch-darkly.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const PAGE_SIZE = 20;
const LD_FLAG_RADIO_BUTTONS = "third-party-subscriptions-radio-buttons";

interface ThirdPartySubscriptionsSession extends Session {
  thirdPartySubscriptions?: {
    userId: string;
    pending: Record<string, string>;
  };
}

export const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;
  const lngParam = locale === "cy" ? "?lng=cy" : "";
  const id = typeof req.query.userId === "string" ? req.query.userId : "";
  const requestedPage = Math.max(1, Number.parseInt((req.query.page as string) ?? "1", 10) || 1);

  const user = await findThirdPartyUserById(id);
  if (!user) {
    return res.redirect(`/manage-third-party-subscribers${lngParam}`);
  }

  const listTypes = await prisma.listType.findMany({
    where: { deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, friendlyName: true, welshFriendlyName: true }
  });

  const session = req.session as ThirdPartySubscriptionsSession;
  // Entering the journey (no page param) discards any unsaved draft; paging via Next always carries ?page=
  const isJourneyStart = req.query.page === undefined;
  if (isJourneyStart || !session.thirdPartySubscriptions || session.thirdPartySubscriptions.userId !== id) {
    session.thirdPartySubscriptions = { userId: id, pending: buildExistingSubscriptions(user.subscriptions, listTypes) };
  }

  const useDropdown = !(await isFeatureEnabled(LD_FLAG_RADIO_BUTTONS, req.user?.id ?? "anonymous"));
  const totalPages = Math.max(1, Math.ceil(listTypes.length / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const pageListTypes = listTypes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  res.render("manage-third-party-subscriptions/index", {
    ...t,
    en,
    cy,
    lngParam,
    userId: id,
    userName: user.name,
    useDropdown,
    listTypes: pageListTypes,
    currentSubscriptions: session.thirdPartySubscriptions!.pending,
    currentPage: page,
    totalPages,
    isLastPage: page >= totalPages,
    pageOf: t.pageOf(page, totalPages)
  });
};

export const postHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const lngParam = locale === "cy" ? "?lng=cy" : "";
  const id = typeof req.query.userId === "string" ? req.query.userId : "";
  const requestedPage = Math.max(1, Number.parseInt((req.query.page as string) ?? "1", 10) || 1);

  const user = await findThirdPartyUserById(id);
  if (!user) {
    return res.redirect(`/manage-third-party-subscribers${lngParam}`);
  }

  const listTypes = await prisma.listType.findMany({
    where: { deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, friendlyName: true, welshFriendlyName: true }
  });

  const session = req.session as ThirdPartySubscriptionsSession;
  if (!session.thirdPartySubscriptions || session.thirdPartySubscriptions.userId !== id) {
    session.thirdPartySubscriptions = { userId: id, pending: buildExistingSubscriptions(user.subscriptions, listTypes) };
  }

  const totalPages = Math.max(1, Math.ceil(listTypes.length / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const isLastPage = page >= totalPages;
  const pageListTypes = listTypes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  for (const listType of pageListTypes) {
    const value = req.body[listType.name] as string | undefined;
    if (value && value !== "UNSELECTED" && value !== "") {
      session.thirdPartySubscriptions!.pending[listType.name] = value;
    } else {
      delete session.thirdPartySubscriptions!.pending[listType.name];
    }
  }

  const action = req.body.action;
  const isSave = action === "save" || (action !== "next" && isLastPage);

  if (!isSave) {
    const targetPage = isLastPage ? page : page + 1;
    return res.redirect(`/manage-third-party-subscriptions?userId=${id}&page=${targetPage}${locale === "cy" ? "&lng=cy" : ""}`);
  }

  const listTypeNameById = new Map(listTypes.map((lt) => [lt.id, lt.name]));
  const beforeSubscriptions = user.subscriptions.map((s) => `${listTypeNameById.get(s.listTypeId) ?? s.listTypeId}:${s.sensitivity}`).join(", ");
  const afterSubscriptions = Object.entries(session.thirdPartySubscriptions!.pending)
    .map(([lt, sens]) => `${lt}:${sens}`)
    .join(", ");

  await updateThirdPartySubscriptions(id, session.thirdPartySubscriptions!.pending);

  delete session.thirdPartySubscriptions;

  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.UPDATE_THIRD_PARTY_SUBSCRIPTIONS,
    entityInfo: `User: ${user.name}, Before: [${beforeSubscriptions}], After: [${afterSubscriptions}]`
  };

  res.redirect(`/manage-third-party-subscriptions-created-success${lngParam}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function buildExistingSubscriptions(subscriptions: { listTypeId: number; sensitivity: string }[], listTypes: { id: number; name: string }[]) {
  const existing: Record<string, string> = {};
  for (const sub of subscriptions) {
    const listType = listTypes.find((lt) => lt.id === sub.listTypeId);
    if (listType) {
      existing[listType.name] = sub.sensitivity;
    }
  }
  return existing;
}
