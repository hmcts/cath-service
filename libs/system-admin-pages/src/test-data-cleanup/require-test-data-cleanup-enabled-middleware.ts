import { isTestSupportEnabled } from "@hmcts/test-support/config";
import { errorViewsCy, errorViewsEn } from "@hmcts/web-core";
import type { NextFunction, Request, RequestHandler, Response } from "express";

// Test support turns the screen on in non-prod. ENABLE_TEST_DATA_CLEANUP turns on only this screen elsewhere (PROD),
// because ENABLE_TEST_SUPPORT would also mount every /test-support route. Read on each call so a config change applies
// without a code change.
export function isTestDataCleanupEnabled(): boolean {
  return isTestSupportEnabled() || process.env.ENABLE_TEST_DATA_CLEANUP === "true";
}

// Where the screen is off it does not exist for anyone, whatever their role
export function requireTestDataCleanupEnabled(): RequestHandler {
  return (_req: Request, res: Response, next: NextFunction) => {
    if (isTestDataCleanupEnabled()) {
      return next();
    }
    renderNotFound(res);
  };
}

export function renderNotFound(res: Response): void {
  res.status(404).render("errors/404", {
    en: errorViewsEn.error404,
    cy: errorViewsCy.error404,
    t: res.locals.locale === "cy" ? errorViewsCy.error404 : errorViewsEn.error404
  });
}
