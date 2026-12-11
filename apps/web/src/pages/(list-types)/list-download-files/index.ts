import { sjpPressListCy as cy, sjpPressListEn as en } from "@hmcts/sjp-press-list";
import type { RequestHandler } from "express";
import { createListDownloadFilesHandler, requireListDownloadAccess } from "../sjp-download-shared.js";

const getHandler = createListDownloadFilesHandler(en, cy, "downloadFiles");

export const GET: RequestHandler[] = [requireListDownloadAccess, getHandler];
