import crypto from "node:crypto";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findThirdPartyUserByName, validateThirdPartyUserName } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface CreateThirdPartyUserSession {
  createThirdPartyUser?: {
    name: string;
    idempotencyToken: string;
    createdUserId?: string;
  };
}

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as CreateThirdPartyUserSession;

  const savedName = session.createThirdPartyUser?.name || "";

  res.render("create-third-party-user/index", {
    ...en,
    errors: undefined,
    name: savedName
  });
};

const postHandler = async (req: Request, res: Response) => {
  const name = req.body.name as string | undefined;

  const validationError = validateThirdPartyUserName(name);
  if (validationError) {
    const errorText = !name || name.trim() === "" ? en.nameRequired : en.nameTooLong;
    return res.render("create-third-party-user/index", {
      ...en,
      errors: [{ ...validationError, text: errorText }],
      name: name || ""
    });
  }

  const existingUser = await findThirdPartyUserByName(name!.trim());
  if (existingUser) {
    return res.render("create-third-party-user/index", {
      ...en,
      errors: [{ href: "#name", text: en.nameDuplicate }],
      name: name || ""
    });
  }

  const session = req.session as CreateThirdPartyUserSession;
  const idempotencyToken = crypto.randomUUID();

  session.createThirdPartyUser = {
    name: name!.trim(),
    idempotencyToken
  };

  res.redirect("/create-third-party-user-summary");
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
