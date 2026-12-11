import { requireRole, USER_ROLES } from "@hmcts/auth";
import { isTestDataCleanupEnabled } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

// The clean-up screen only exists where it is enabled (test support, or ENABLE_TEST_DATA_CLEANUP), so its tile is hidden everywhere else
const TEST_DATA_CLEANUP_HREF = "/test-data-cleanup";

const getHandler = async (_req: Request, res: Response) => {
  const locale = res.locals.locale || "en";
  const t = locale === "cy" ? cy : en;
  const lngParam = locale === "cy" ? "?lng=cy" : "";
  const isCleanupAvailable = isTestDataCleanupEnabled();

  res.render("migration/index", {
    ...t,
    en,
    cy,
    lngParam,
    tiles: t.tiles.filter((tile) => isCleanupAvailable || tile.href !== TEST_DATA_CLEANUP_HREF).map((tile) => ({ ...tile, href: `${tile.href}${lngParam}` }))
  });
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
