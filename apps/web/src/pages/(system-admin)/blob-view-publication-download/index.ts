import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getJsonContent } from "@hmcts/publication";
import type { Request, RequestHandler, Response } from "express";

const getHandler = async (req: Request, res: Response) => {
  const artefactId = req.query.artefactId as string;

  if (!artefactId) {
    return res.redirect("/blob-view-locations");
  }

  const jsonContent = await getJsonContent(artefactId);

  if (!jsonContent) {
    return res.status(404).render("errors/404");
  }

  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", `attachment; filename="${artefactId}.json"`);
  res.send(JSON.stringify(jsonContent));
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
