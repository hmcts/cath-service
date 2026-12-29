import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const isHidden = req.query.state === "hidden";
  const title = isHidden ? en.successHiddenTitle : en.successShownTitle;

  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  res.render("list-type-visibility-success/index", {
    t: en,
    pageTitle: title,
    title,
    body: isHidden ? en.successHiddenBody : en.successShownBody
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
