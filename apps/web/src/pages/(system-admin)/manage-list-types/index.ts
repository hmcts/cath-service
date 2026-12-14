import { requireRole, USER_ROLES } from "@hmcts/auth";
import { findAllListTypes } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (_req: Request, res: Response) => {
  const listTypes = (await findAllListTypes())
    .map((listType) => ({
      id: listType.id,
      name: listType.friendlyName || listType.name,
      isHidden: listType.isHidden,
      configureUrl: `/manage-list-type?id=${listType.id}`
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  res.render("manage-list-types/index", {
    ...en,
    listTypes
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
