import { blockUserAccess, requireAuth } from "@hmcts/auth";
import { permanentRedirect } from "@hmcts/web-core";
import type { RequestHandler } from "express";

export const GET: RequestHandler[] = [requireAuth(), blockUserAccess(), permanentRedirect("/subscription-configure-list-preview")];
