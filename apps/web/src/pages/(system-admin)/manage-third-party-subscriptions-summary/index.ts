import { requireRole, USER_ROLES } from "@hmcts/auth";
import { permanentRedirect } from "@hmcts/web-core";
import type { RequestHandler } from "express";

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), permanentRedirect("/manage-third-party-subscriptions")];
