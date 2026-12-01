import { errorViewsCy, errorViewsEn } from "@hmcts/web-core";
import type { Request, Response } from "express";

export const GET = async (_req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? errorViewsCy.error500 : errorViewsEn.error500;
  res.status(500).render("errors/500", {
    en: errorViewsEn.error500,
    cy: errorViewsCy.error500,
    t
  });
};
