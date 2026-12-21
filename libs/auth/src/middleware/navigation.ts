import type { NextFunction, Request, Response } from "express";
import { buildNavigationItems, buildVerifiedUserNavigation } from "./navigation-helper.js";

/**
 * Middleware to set navigation state based on authentication status
 * Sets res.locals.isAuthenticated and res.locals.navigation for global navigation
 * Navigation items are role-based and appear on all pages for authenticated users
 */
export function authNavigationMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    res.locals.isAuthenticated = req.isAuthenticated();
    // res.locals.navigation is the shared translations object (copied by reference in translationMiddleware),
    // so mutating it leaks one request's items into concurrent requests. Always assign a per-request copy.
    res.locals.navigation = { ...res.locals.navigation, verifiedItems: getVerifiedItems(req, res) };

    next();
  };
}

function getVerifiedItems(req: Request, res: Response) {
  if (!req.isAuthenticated() || !req.user?.role) {
    return undefined;
  }
  if (req.user.role === "VERIFIED") {
    return buildVerifiedUserNavigation(req.path, res.locals.locale || "en");
  }
  return buildNavigationItems(req.user.role, req.path);
}
