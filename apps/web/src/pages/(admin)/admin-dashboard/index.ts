import { getPendingCount } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getUserMessages } from "@hmcts/user-communication";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const userRole = req.user?.role;

  // Filter tiles based on user role
  // CTSC admins see all 4 tiles, Local admins see only first 3 tiles
  const tiles = userRole === USER_ROLES.INTERNAL_ADMIN_CTSC ? en.tiles : en.tiles.slice(0, 3);

  const pendingCount = userRole === USER_ROLES.INTERNAL_ADMIN_CTSC ? await getPendingCount() : 0;

  const communicationMessages = [...(res.locals.communicationMessages ?? []), ...(await getUserMessages(req.user, res.locals.locale || "en"))];

  res.render("admin-dashboard/index", {
    pageTitle: en.pageTitle,
    tiles,
    pendingCount,
    notificationText: en.notificationText,
    notificationLink: en.notificationLink,
    communicationMessages
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN, USER_ROLES.INTERNAL_ADMIN_CTSC, USER_ROLES.INTERNAL_ADMIN_LOCAL]), getHandler];
