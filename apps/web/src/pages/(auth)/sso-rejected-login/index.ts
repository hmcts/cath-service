import type { Request, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

export const GET = (_req: Request, res: Response) => {
  res.render("sso-rejected-login/index", { en, cy });
};
