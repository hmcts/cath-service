import { requireRole, USER_ROLES } from "@hmcts/auth";
import { permanentRedirect } from "@hmcts/web-core";
import type { RequestHandler } from "express";

export const ROUTES = ["/bulk-create-media-accounts", "/bulk-create-media-accounts-confirmation", "/bulk-create-media-accounts-confirmed"];

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), permanentRedirect("/system-admin-dashboard")];
