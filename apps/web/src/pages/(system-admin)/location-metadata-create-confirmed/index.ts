import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { LocationMetadataSession } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const language = req.query.lng === "cy" ? "cy" : "en";
  const content = language === "cy" ? cy : en;
  const session = req.session as LocationMetadataSession;

  delete session.locationMetadata;

  res.render("location-metadata-create-confirmed/index", {
    ...content,
    lng: language === "cy" ? "cy" : ""
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
