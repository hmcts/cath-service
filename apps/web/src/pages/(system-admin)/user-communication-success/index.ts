import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { UserCommunicationSession } from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;
  const session = req.session as UserCommunicationSession;
  const operation = session.userCommunication?.operation;

  if (!operation) {
    return res.redirect(`/user-communication-management${locale === "cy" ? "?lng=cy" : ""}`);
  }

  delete session.userCommunication;

  const titles = { created: t.titleCreated, updated: t.titleUpdated, deleted: t.titleDeleted };
  res.render("user-communication-success/index", { en, cy, t, title: titles[operation] });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
