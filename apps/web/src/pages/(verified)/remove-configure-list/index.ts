import { blockUserAccess, requireAuth } from "@hmcts/auth";
import { temporaryRedirect } from "@hmcts/web-core";
import type { RequestHandler } from "express";

export const GET: RequestHandler[] = [requireAuth(), blockUserAccess(), temporaryRedirect("/subscription-configure-list-preview")];
