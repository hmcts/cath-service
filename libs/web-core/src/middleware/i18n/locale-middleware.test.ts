import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { listPagePaths, localeMiddleware, renderInterceptorMiddleware, translationMiddleware } from "./locale-middleware.js";

describe("localeMiddleware", () => {
  it("should set locale from query parameter", () => {
    const middleware = localeMiddleware();
    const req = {
      query: { lng: "cy" },
      session: {},
      cookies: {}
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(req.session.locale).toBe("cy");
    expect(res.locals.locale).toBe("cy");
    expect(res.locals.otherLocale).toBe("en");
    expect(next).toHaveBeenCalled();
  });

  it("should set a lax locale cookie so the locale survives cross-site login returns", () => {
    const middleware = localeMiddleware();
    const req = {
      query: { lng: "cy" },
      session: {},
      cookies: {}
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;

    middleware(req, res, vi.fn());

    expect(res.cookie).toHaveBeenCalledWith("locale", "cy", expect.objectContaining({ sameSite: "lax", httpOnly: true }));
  });

  it("should use session locale when no query param", () => {
    const middleware = localeMiddleware();
    const req = {
      query: {},
      session: { locale: "cy" },
      cookies: {}
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.locale).toBe("cy");
    expect(res.locals.otherLocale).toBe("en");
    expect(next).toHaveBeenCalled();
  });

  it("should use cookie locale when no query or session", () => {
    const middleware = localeMiddleware();
    const req = {
      query: {},
      session: {},
      cookies: { locale: "cy" }
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.locale).toBe("cy");
    expect(res.locals.otherLocale).toBe("en");
    expect(next).toHaveBeenCalled();
  });

  it("should default to en when no locale specified", () => {
    const middleware = localeMiddleware();
    const req = {
      query: {},
      session: {},
      cookies: {}
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.locale).toBe("en");
    expect(res.locals.otherLocale).toBe("cy");
    expect(next).toHaveBeenCalled();
  });

  it("should reject unsupported locales", () => {
    const middleware = localeMiddleware();
    const req = {
      query: { lng: "fr" },
      session: {},
      cookies: {}
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.locale).toBe("en");
    expect(next).toHaveBeenCalled();
  });
  it("should force English on English-only paths without changing the stored preference", () => {
    const middleware = localeMiddleware({ englishOnlyPaths: ["/system-admin-dashboard"] });
    const req = {
      path: "/system-admin-dashboard",
      query: { lng: "cy" },
      session: { locale: "cy" },
      cookies: { locale: "cy" }
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.locale).toBe("en");
    expect(req.session.locale).toBe("cy");
    expect(res.cookie).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it("should force English on nested routes under an English-only path", () => {
    const middleware = localeMiddleware({ englishOnlyPaths: ["/media-applications"] });
    const req = {
      path: "/media-applications/123/approve",
      query: { lng: "cy" },
      session: {},
      cookies: {}
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;

    middleware(req, res, vi.fn());

    expect(res.locals.locale).toBe("en");
  });

  it("should allow Welsh on paths that only share a prefix with an English-only path", () => {
    const middleware = localeMiddleware({ englishOnlyPaths: ["/manual-upload"] });
    const req = {
      path: "/manual-upload-guidance",
      query: { lng: "cy" },
      session: {},
      cookies: {}
    } as unknown as Request;
    const res = {
      locals: {},
      cookie: vi.fn()
    } as unknown as Response;

    middleware(req, res, vi.fn());

    expect(res.locals.locale).toBe("cy");
  });
});

describe("listPagePaths", () => {
  it("should return a URL path for each page directory", () => {
    const pagesDir = mkdtempSync(path.join(os.tmpdir(), "pages-"));
    mkdirSync(path.join(pagesDir, "admin-dashboard"));
    mkdirSync(path.join(pagesDir, "manual-upload"));
    writeFileSync(path.join(pagesDir, "not-a-page.ts"), "");

    const result = listPagePaths([pagesDir]);

    expect(result.sort()).toEqual(["/admin-dashboard", "/manual-upload"]);
    rmSync(pagesDir, { recursive: true });
  });

  it("should ignore directories that do not exist", () => {
    const result = listPagePaths([path.join(os.tmpdir(), "does-not-exist-1946")]);

    expect(result).toEqual([]);
  });
});

describe("translationMiddleware", () => {
  const translations = {
    en: {
      welcome: "Welcome",
      navigation: {
        home: "Home"
      },
      language: {
        switch: "Cymraeg"
      }
    },
    cy: {
      welcome: "Croeso",
      navigation: {
        home: "Hafan"
      },
      language: {
        switch: "English"
      }
    }
  };

  it("should inject English translations into res.locals", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => false
    } as unknown as Request;
    const res = {
      locals: { locale: "en" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Welcome");
    expect(res.locals.navigation.home).toBe("Home");
    expect(res.locals.languageToggle.link).toBe("?lng=cy");
    expect(res.locals.languageToggle.text).toBe("Cymraeg");
    expect(next).toHaveBeenCalled();
  });

  it("should inject Welsh translations into res.locals", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => false
    } as unknown as Request;
    const res = {
      locals: { locale: "cy" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Croeso");
    expect(res.locals.navigation.home).toBe("Hafan");
    expect(res.locals.languageToggle.link).toBe("?lng=en");
    expect(res.locals.languageToggle.text).toBe("English");
    expect(next).toHaveBeenCalled();
  });

  it("should handle missing locale gracefully", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => false
    } as unknown as Request;
    const res = {
      locals: {}
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Welcome");
    expect(res.locals.languageToggle.link).toBe("?lng=cy");
    expect(next).toHaveBeenCalled();
  });

  it("should preserve existing query parameters when switching language", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: { locationId: "9", filter: "active" },
      isAuthenticated: () => false
    } as unknown as Request;
    const res = {
      locals: { locale: "en" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.languageToggle.link).toContain("locationId=9");
    expect(res.locals.languageToggle.link).toContain("filter=active");
    expect(res.locals.languageToggle.link).toContain("lng=cy");
    expect(next).toHaveBeenCalled();
  });

  it("should not set language toggle for SYSTEM_ADMIN users", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => true,
      user: { role: "SYSTEM_ADMIN" }
    } as unknown as Request;
    const res = {
      locals: { locale: "en" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Welcome");
    expect(res.locals.languageToggle).toBeUndefined();
    expect(next).toHaveBeenCalled();
  });

  it("should not set language toggle for INTERNAL_ADMIN_CTSC users", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => true,
      user: { role: "INTERNAL_ADMIN_CTSC" }
    } as unknown as Request;
    const res = {
      locals: { locale: "en" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Welcome");
    expect(res.locals.languageToggle).toBeUndefined();
    expect(next).toHaveBeenCalled();
  });

  it("should not set language toggle for INTERNAL_ADMIN_LOCAL users", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => true,
      user: { role: "INTERNAL_ADMIN_LOCAL" }
    } as unknown as Request;
    const res = {
      locals: { locale: "en" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Welcome");
    expect(res.locals.languageToggle).toBeUndefined();
    expect(next).toHaveBeenCalled();
  });

  it("should set language toggle for VERIFIED users", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => true,
      user: { role: "VERIFIED" }
    } as unknown as Request;
    const res = {
      locals: { locale: "en" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Welcome");
    expect(res.locals.languageToggle).toBeDefined();
    expect(res.locals.languageToggle.link).toBe("?lng=cy");
    expect(next).toHaveBeenCalled();
  });

  it("should set language toggle for unauthenticated users", () => {
    const middleware = translationMiddleware(translations);
    const req = {
      query: {},
      isAuthenticated: () => false
    } as unknown as Request;
    const res = {
      locals: { locale: "en" }
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.locals.welcome).toBe("Welcome");
    expect(res.locals.languageToggle).toBeDefined();
    expect(res.locals.languageToggle.link).toBe("?lng=cy");
    expect(next).toHaveBeenCalled();
  });
});

describe("renderInterceptorMiddleware", () => {
  it("should intercept render and select English content when locale is en", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "en", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with language-specific content
    res.render("test-view", {
      en: { title: "English Title", description: "English Description" },
      cy: { title: "Welsh Title", description: "Welsh Description" }
    });

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "en",
        serviceName: "Test Service",
        title: "English Title",
        description: "English Description"
      },
      undefined
    );
    expect(next).toHaveBeenCalled();
  });

  it("should intercept render and select Welsh content when locale is cy", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "cy", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with language-specific content
    res.render("test-view", {
      en: { title: "English Title", description: "English Description" },
      cy: { title: "Welsh Title", description: "Welsh Description" }
    });

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "cy",
        serviceName: "Test Service",
        title: "Welsh Title",
        description: "Welsh Description"
      },
      undefined
    );
    expect(next).toHaveBeenCalled();
  });

  it("should pass through non-language content unchanged", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "en", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with regular content (no language keys)
    res.render("test-view", {
      title: "Regular Title",
      description: "Regular Description"
    });

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "en",
        serviceName: "Test Service",
        title: "Regular Title",
        description: "Regular Description"
      },
      undefined
    );
    expect(next).toHaveBeenCalled();
  });

  it("should handle render with callback function", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "en", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();
    const callback = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with language content and callback
    res.render(
      "test-view",
      {
        en: { title: "English Title" },
        cy: { title: "Welsh Title" }
      },
      callback
    );

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "en",
        serviceName: "Test Service",
        title: "English Title"
      },
      callback
    );
    expect(next).toHaveBeenCalled();
  });

  it("should handle render with callback as second parameter", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "en", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();
    const callback = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with callback as second parameter
    res.render("test-view", callback);

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "en",
        serviceName: "Test Service"
      },
      callback
    );
    expect(next).toHaveBeenCalled();
  });

  it("should handle render with no options", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "en", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with just view name
    res.render("test-view");

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "en",
        serviceName: "Test Service"
      },
      undefined
    );
    expect(next).toHaveBeenCalled();
  });

  it("should fallback to English when locale not found", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "fr", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with language content
    res.render("test-view", {
      en: { title: "English Title" },
      cy: { title: "Welsh Title" }
    });

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "fr",
        serviceName: "Test Service",
        title: "English Title"
      },
      undefined
    );
    expect(next).toHaveBeenCalled();
  });

  it("should handle missing locale in res.locals", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with language content
    res.render("test-view", {
      en: { title: "English Title" },
      cy: { title: "Welsh Title" }
    });

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        serviceName: "Test Service",
        title: "English Title"
      },
      undefined
    );
    expect(next).toHaveBeenCalled();
  });

  it("should handle null options", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "en", serviceName: "Test Service" },
      render: originalRender
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render with undefined options
    res.render("test-view", undefined);

    expect(originalRender).toHaveBeenCalledWith(
      "test-view",
      {
        locale: "en",
        serviceName: "Test Service"
      },
      undefined
    );
    expect(next).toHaveBeenCalled();
  });

  it("should preserve this context when calling original render", () => {
    const middleware = renderInterceptorMiddleware();
    const originalRender = vi.fn();
    const req = {} as Request;
    const res = {
      locals: { locale: "en" },
      render: originalRender,
      statusCode: 200
    } as unknown as Response;
    const next = vi.fn();

    middleware(req, res, next);

    // Call the intercepted render
    res.render("test-view", { title: "Test" });

    // Verify the original render was called with correct context
    expect(originalRender).toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });
});
