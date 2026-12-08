import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getUserById } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const language = req.query.lng === "cy" ? "cy" : "en";
  const content = language === "cy" ? cy : en;
  const userId = typeof req.query.id === "string" ? req.query.id : undefined;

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
      createdDate: content.formatDate(user.createdDate),
      lastSignedInDate: user.lastSignedInDate ? content.formatDate(user.lastSignedInDate) : content.neverSignedIn
    };

    res.render("manage-user/index", {
      ...content,
      user: formattedUser,
      lng: language === "cy" ? "cy" : ""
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
