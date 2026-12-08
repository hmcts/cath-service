import { errorViewsCy, errorViewsEn } from "@hmcts/web-core";
import type { Request, Response } from "express";

export const GET = async (_req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? errorViewsCy.error404 : errorViewsEn.error404;
  res.status(404).render("errors/404", {
    en: errorViewsEn.error404,
    cy: errorViewsCy.error404,
    t
  });
};
