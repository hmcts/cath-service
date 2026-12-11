import { requireRole, USER_ROLES } from "@hmcts/auth";
import { formatCommunicationType, formatLastUpdated, formatTargets, listCommunications } from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;
  const communications = await listCommunications();

  const rows = communications.map((communication, index) => ({
    id: communication.id,
    number: index + 1,
    type: formatCommunicationType(communication.communicationType, locale),
    targets: formatTargets(communication.targets, locale),
    message: communication.message,
    welshMessage: communication.welshMessage,
    lastUpdated: formatLastUpdated(communication.updatedAt, locale)
  }));

  res.render("user-communication-management/index", { en, cy, t, rows });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
