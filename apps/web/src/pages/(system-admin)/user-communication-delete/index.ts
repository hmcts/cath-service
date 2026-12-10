import { requireRole, USER_ROLES } from "@hmcts/auth";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import {
  formatCommunicationType,
  formatTargets,
  getCommunication,
  removeCommunication,
  type UserCommunicationSession,
  type UserCommunicationSummary
} from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const CONFIRMATION_FIELD = "confirmation";

const getHandler = async (req: Request, res: Response) => {
  const communication = await findRequestedCommunication(req);
  if (!communication) {
    return res.status(404).render("errors/404");
  }

  renderPage(res, communication);
};

const postHandler = async (req: Request, res: Response) => {
  const communication = await findRequestedCommunication(req);
  if (!communication) {
    return res.status(404).render("errors/404");
  }

  const lngParam = res.locals.locale === "cy" ? "?lng=cy" : "";
  const confirmation = req.body?.[CONFIRMATION_FIELD];

  if (confirmation === "no") {
    return res.redirect(`/user-communication-management${lngParam}`);
  }

  if (confirmation !== "yes") {
    return renderPage(res, communication, true);
  }

  // Another admin may have deleted it since the page loaded
  if (!(await removeCommunication(communication.id))) {
    return res.status(404).render("errors/404");
  }

  (req.session as UserCommunicationSession).userCommunication = { operation: "deleted" };
  req.auditMetadata = {
    shouldLog: true,
    action: AuditLogAction.DELETE_USER_COMMUNICATION,
    entityInfo: `ID: ${communication.id}, Type: ${communication.communicationType}`
  };

  res.redirect(`/user-communication-success${lngParam}`);
};

async function findRequestedCommunication(req: Request): Promise<UserCommunicationSummary | null> {
  return typeof req.query.id === "string" ? getCommunication(req.query.id) : null;
}

function renderPage(res: Response, communication: UserCommunicationSummary, hasSelectionError = false) {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;

  res.render("user-communication-delete/index", {
    en,
    cy,
    t,
    communication: {
      type: formatCommunicationType(communication.communicationType, locale),
      targets: formatTargets(communication.targets, locale),
      message: communication.message,
      welshMessage: communication.welshMessage
    },
    errors: hasSelectionError ? [{ text: t.noSelectionError, href: `#${CONFIRMATION_FIELD}` }] : undefined,
    radioError: hasSelectionError ? { text: t.noSelectionError } : undefined
  });
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
