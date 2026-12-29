import { existsSync, readdirSync } from "node:fs";
import type { NextFunction, Request, Response } from "express";
import type { Translations } from "./translation-loader.js";
import "passport";

declare module "express-session" {
  interface SessionData {
    locale?: string;
  }
}

declare global {
  namespace Express {
    interface User {
      role?: string;
    }
  }
}

export interface LocaleMiddlewareOptions {
  supportedLocales?: string[];
  defaultLocale?: string;
  queryParam?: string;
  cookieName?: string;
  englishOnlyPaths?: string[];
}

export function localeMiddleware(options: LocaleMiddlewareOptions = {}) {
  const { supportedLocales = ["en", "cy"], defaultLocale = "en", queryParam = "lng", cookieName = "locale", englishOnlyPaths = [] } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    // Admin and System Admin pages are internal staff tools and are English only.
    // The stored preference is left alone so public pages keep the user's chosen language.
    if (isEnglishOnlyPath(req.path, englishOnlyPaths)) {
      res.locals.locale = "en";
      res.locals.otherLocale = "cy";
      return next();
    }

    let locale = defaultLocale;

    if (req.query[queryParam] && typeof req.query[queryParam] === "string") {
      const queryLocale = req.query[queryParam];
      if (supportedLocales.includes(queryLocale)) {
        locale = queryLocale;
      }
    } else if (req.session?.locale && supportedLocales.includes(req.session.locale)) {
      locale = req.session.locale;
    } else if (req.cookies?.[cookieName] && supportedLocales.includes(req.cookies[cookieName])) {
      locale = req.cookies[cookieName];
    }

    if (req.session) {
      req.session.locale = locale;
    }

    if (req.cookies) {
      // Lax, not strict: the locale must survive cross-site returns from identity providers
      // (B2C, SSO, IDAM), where passport regenerates the session and drops session.locale.
      res.cookie(cookieName, locale, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60 * 1000
      });
    }

    res.locals.locale = locale;
    res.locals.otherLocale = locale === "en" ? "cy" : "en";

    next();
  };
}

export function listPagePaths(pagesDirs: string[]): string[] {
  return pagesDirs
    .filter((dir) => existsSync(dir))
    .flatMap((dir) => readdirSync(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => `/${entry.name}`);
}

export function translationMiddleware(translations: Translations) {
  return (req: Request, res: Response, next: NextFunction) => {
    const locale = res.locals.locale || "en";
    const otherLocale = locale === "en" ? "cy" : "en";

    const { pageTitle: _pageTitle, title: _title, ...currentTranslations } = translations[locale] || translations.en || {};

    Object.assign(res.locals, currentTranslations);

    // Check if user is an admin (system admin or internal admin)
    const isAdmin = req.isAuthenticated() && req.user?.role && ["SYSTEM_ADMIN", "INTERNAL_ADMIN_CTSC", "INTERNAL_ADMIN_LOCAL"].includes(req.user.role);

    // Only set language toggle for non-admin users
    if (!isAdmin) {
      // Preserve existing query parameters and update/add lng parameter
      const queryParams = new URLSearchParams(req.query as Record<string, string>);
      queryParams.set("lng", otherLocale);
      const queryString = queryParams.toString();

      res.locals.languageToggle = {
        link: `?${queryString}`,
        text: currentTranslations.language?.switch || otherLocale.toUpperCase()
      };
    }

    next();
  };
}

export function renderInterceptorMiddleware() {
  return (_req: Request, res: Response, next: NextFunction) => {
    const originalRender = res.render.bind(res);

    res.render = (view: string, options?: any, callback?: any) => {
      // Handle different function signatures
      let opts = options;
      let cb = callback;

      if (typeof options === "function") {
        cb = options;
        opts = {};
      }

      // If options contains both 'en' and 'cy' keys, select based on locale
      if (opts && typeof opts === "object" && "en" in opts && "cy" in opts) {
        const { en, cy: _cy, ...otherContent } = opts;
        const locale = res.locals.locale || "en";
        const selectedContent = opts[locale] || en || {};

        // Merge selected content with existing locals
        opts = {
          ...res.locals,
          ...selectedContent,
          ...otherContent
        };
      } else if (opts && typeof opts === "object") {
        // Merge provided options with locals
        opts = {
          ...res.locals,
          ...opts
        };
      } else {
        // Use locals if no options provided
        opts = res.locals;
      }

      return originalRender(view, opts, cb);
    };

    next();
  };
}

function isEnglishOnlyPath(requestPath: string, englishOnlyPaths: string[]): boolean {
  return englishOnlyPaths.some((pagePath) => requestPath === pagePath || requestPath.startsWith(`${pagePath}/`));
}
