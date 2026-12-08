import { getArtefactById, requirePublicationAccess } from "@hmcts/publication";
import type { Request, RequestHandler, Response } from "express";

const handler: RequestHandler = async (req: Request, res: Response) => {
  const artefactId = typeof req.query.artefactId === "string" ? req.query.artefactId : undefined;

  if (!artefactId) {
    return res.redirect("/400");
  }

  try {
    const artefact = await getArtefactById(artefactId);

    if (!artefact) {
      return res.redirect("/404");
    }

    if (artefact.isFlatFile) {
      const lng = typeof req.query.lng === "string" ? `?lng=${encodeURIComponent(req.query.lng)}` : "";
      return res.redirect(`/hearing-lists/${encodeURIComponent(artefact.locationId)}/${encodeURIComponent(artefact.artefactId)}${lng}`);
    }

    return res.status(501).render("publication-not-implemented", {
      message: "This publication type is not yet available for viewing."
    });
  } catch (error) {
    console.error("Error loading publication:", error);
    return res.redirect("/500");
  }
};

export const GET = [requirePublicationAccess(), handler];
