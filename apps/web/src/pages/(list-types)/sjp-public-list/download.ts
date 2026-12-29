import type { RequestHandler } from "express";
import { handleBlobDownload, requireVerifiedUser } from "../sjp-download-shared.js";

const getHandler: RequestHandler = async (req, res) => {
  return handleBlobDownload(req, res);
};

export const GET: RequestHandler[] = [requireVerifiedUser, getHandler];
