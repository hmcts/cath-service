import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const LANDING_PAGE_VARIANT: "tiles" | "radios" = "tiles";

const getHandler = async (_req: Request, res: Response) => {
  const template = LANDING_PAGE_VARIANT === "tiles" ? "reference-data/index-tiles" : "reference-data/index-radios";

  res.render(template, {
    ...en,
    radioItems: en.options.map((option) => ({
      value: option.value,
      text: option.label,
      hint: { text: option.description }
    })),
    radioError: undefined,
    errors: undefined
  });
};

const postHandler = async (req: Request, res: Response) => {
  const selected = req.body.action;

  if (!selected) {
    const errors = [{ text: en.noSelectionError, href: "#action" }];
    return res.render("reference-data/index-radios", {
      ...en,
      radioItems: en.options.map((option) => ({
        value: option.value,
        text: option.label,
        hint: { text: option.description }
      })),
      radioError: { text: en.noSelectionError },
      errors
    });
  }

  const option = en.options.find((o) => o.value === selected);
  const redirectUrl = option?.href ?? "/reference-data";
  res.redirect(redirectUrl);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
