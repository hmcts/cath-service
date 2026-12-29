import type { Request, Response } from "express";
import { en } from "./en.js";

export const GET = async (req: Request, res: Response) => {
  // Get the success data from session
  const regionSuccess = req.session.regionSuccess;

  // Clear the session data
  delete req.session.regionSuccess;

  // If no success data, redirect to add-region page
  if (!regionSuccess) {
    return res.redirect("/add-region");
  }

  res.render("add-region-success/index", {
    ...en,
    regionSuccess
  });
};
