import type { RequestHandler } from "express";
import { handleBlobDownload, requireListDownloadAccess } from "../sjp-download-shared.js";

const getHandler: RequestHandler = async (req, res) => {
  return handleBlobDownload(req, res);
};

export const GET: RequestHandler[] = [requireListDownloadAccess, getHandler];
