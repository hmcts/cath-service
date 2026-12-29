import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

interface DeleteCourtSession {
  deleteCourt?: {
    locationId: number;
    name: string;
    welshName: string;
  };
}

const getHandler = async (req: Request, res: Response) => {
  const session = req.session as DeleteCourtSession;

  if (!session.deleteCourt) {
    return res.redirect("/delete-court-reference-data");
  }

  res.render("delete-court-subscription-success/index", {
    ...en,
    locationName: session.deleteCourt.name
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
