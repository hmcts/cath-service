import type { Request, Response } from "express";
import { en } from "./en.js";

export const GET = async (req: Request, res: Response) => {
  // Get the success data from session
  const jurisdictionSuccess = req.session.jurisdictionSuccess;

  // Clear the session data
  delete req.session.jurisdictionSuccess;

  // If no success data, redirect to add-jurisdiction page
  if (!jurisdictionSuccess) {
    return res.redirect("/add-jurisdiction");
  }

  res.render("add-jurisdiction-success/index", {
    ...en,
    jurisdictionSuccess
  });
};
