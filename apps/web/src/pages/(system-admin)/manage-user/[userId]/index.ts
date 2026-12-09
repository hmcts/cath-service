import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getUserById } from "@hmcts/system-admin-pages";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const userId = getParam(req.params, "userId");

  if (!userId) {
    return res.status(404).render("errors/404");
  }

  try {
    const user = await getUserById(userId);

    if (!user) {
      return res.status(404).render("errors/404");
    }

    const PROVENANCE_DISPLAY: Record<string, string> = { PI_AAD: "B2C" };

    const formattedUser = {
      ...user,
      userProvenance: PROVENANCE_DISPLAY[user.userProvenance] || user.userProvenance,
      createdDate: en.formatDate(user.createdDate),
      lastSignedInDate: user.lastSignedInDate ? en.formatDate(user.lastSignedInDate) : en.neverSignedIn
    };

    res.render("manage-user/[userId]/index", {
      ...en,
      user: formattedUser
    });
  } catch (error) {
    console.error("Error fetching user:", {
      error,
      userId,
      timestamp: new Date().toISOString()
    });
    return res.status(500).render("errors/500");
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
