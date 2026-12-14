import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findThirdPartyUserByName, validateName } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import type { Session } from "express-session";
import { en } from "./en.js";

interface ThirdPartyCreateSession extends Session {
  thirdPartyCreate?: {
    name: string;
    createdId?: string;
    createdName?: string;
  };
}

export const getHandler = async (req: Request, res: Response) => {
  const session = req.session as ThirdPartyCreateSession;

  res.render("third-party-subscribers/create/index", {
    ...en,
    data: { name: session.thirdPartyCreate?.name ?? "" }
  });
};

export const postHandler = async (req: Request, res: Response) => {
  const session = req.session as ThirdPartyCreateSession;

  const name = (req.body.name as string | undefined) ?? "";
  const error = validateName(name);

  if (error) {
    return res.render("third-party-subscribers/create/index", {
      ...en,
      errors: [error],
      data: { name }
    });
  }

  const existing = await findThirdPartyUserByName(name);
  if (existing) {
    return res.render("third-party-subscribers/create/index", {
      ...en,
      errors: [{ href: "#name", text: en.duplicateNameError }],
      data: { name }
    });
  }

  if (!session.thirdPartyCreate) {
    session.thirdPartyCreate = { name };
  } else {
    session.thirdPartyCreate.name = name;
    delete session.thirdPartyCreate.createdId;
  }

  res.redirect("/third-party-subscribers/create/summary");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
