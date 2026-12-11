import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const REDIRECT_MAP: Record<string, string> = {
  create: "/jurisdiction-data-create",
  modify: "/jurisdiction-data-list"
};

const getHandler = async (_req: Request, res: Response) => {
  res.render("jurisdiction-data/index", {
    ...en,
    t: en,
    radioItems: en.options.map((option) => ({
      value: option.value,
      text: option.label
    })),
    radioError: undefined,
    errors: undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const selected = req.body.action;

  if (!selected || !REDIRECT_MAP[selected]) {
    const errors = [{ text: en.noSelectionError, href: "#action" }];
    return res.render("jurisdiction-data/index", {
      ...en,
      t: en,
      radioItems: en.options.map((option) => ({
        value: option.value,
        text: option.label
      })),
      radioError: { text: en.noSelectionError },
      errors
    });
  }

  res.redirect(REDIRECT_MAP[selected]);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
