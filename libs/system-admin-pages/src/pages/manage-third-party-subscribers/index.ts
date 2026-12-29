import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findAllThirdPartyUsers } from "@hmcts/third-party-user";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

export const getHandler = async (_req: Request, res: Response) => {
  const users = await findAllThirdPartyUsers();

  res.render("manage-third-party-subscribers/index", {
    ...en,
    users: users.map((u) => ({
      id: u.id,
      name: u.name,
      createdAt: u.createdAt.toLocaleDateString("en-GB")
    }))
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
