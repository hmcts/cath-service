import type { Request, Response } from "express";
import { en } from "./en.js";

export const GET = async (req: Request, res: Response) => {
  // Get the success flag from session
  const subJurisdictionSuccess = req.session.subJurisdictionSuccess;

  // Clear the session data
  delete req.session.subJurisdictionSuccess;

  // If no success data, redirect to add-sub-jurisdiction page
  if (!subJurisdictionSuccess) {
    return res.redirect("/add-sub-jurisdiction");
  }

  res.render("add-sub-jurisdiction-success/index", {
    ...en
  });
};
