import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirectUnauthenticated } from "./redirect-helpers.js";

vi.mock("../config/sso-config.js", () => ({
  isSsoConfigured: vi.fn()
}));

import { isSsoConfigured } from "../config/sso-config.js";

describe("redirectUnauthenticated", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("when SSO is configured", () => {
    beforeEach(() => {
      vi.mocked(isSsoConfigured).mockReturnValue(true);
    });

    it.each([
      { name: "/login for /admin-dashboard", originalUrl: "/admin-dashboard", expected: "/login" },
      { name: "/login for /system-admin-dashboard", originalUrl: "/system-admin-dashboard", expected: "/login" },
      { name: "/login for /admin-dashboard with query params", originalUrl: "/admin-dashboard?foo=bar", expected: "/login" },
      { name: "/sign-in for non-admin pages", originalUrl: "/account-home", expected: "/sign-in" },
      { name: "/sign-in for public pages", originalUrl: "/search", expected: "/sign-in" }
    ])("should redirect to $name", ({ originalUrl, expected }) => {
      const req = {
        originalUrl,
        session: {}
      } as unknown as Request;
      const res = {
        redirect: vi.fn()
      } as unknown as Response;

      redirectUnauthenticated(req, res);

      expect(res.redirect).toHaveBeenCalledWith(expected);
      expect(req.session.returnTo).toBe(originalUrl);
    });
  });

  describe("when SSO is not configured", () => {
    beforeEach(() => {
      vi.mocked(isSsoConfigured).mockReturnValue(false);
    });

    it.each([
      { name: "/admin-dashboard", originalUrl: "/admin-dashboard" },
      { name: "/system-admin-dashboard", originalUrl: "/system-admin-dashboard" },
      { name: "non-admin pages", originalUrl: "/account-home" }
    ])("should redirect to /sign-in for $name", ({ originalUrl }) => {
      const req = {
        originalUrl,
        session: {}
      } as unknown as Request;
      const res = {
        redirect: vi.fn()
      } as unknown as Response;

      redirectUnauthenticated(req, res);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
      expect(req.session.returnTo).toBe(originalUrl);
    });
  });

  describe("edge cases", () => {
    it.each([
      { name: "handle URLs with trailing slashes", originalUrl: "/admin-dashboard/", expected: "/login" },
      { name: "handle URLs with hash fragments", originalUrl: "/admin-dashboard#section", expected: "/login" },
      { name: "not match URLs that contain admin-dashboard as substring", originalUrl: "/not-admin-dashboard", expected: "/sign-in" }
    ])("should $name", ({ originalUrl, expected }) => {
      vi.mocked(isSsoConfigured).mockReturnValue(true);

      const req = {
        originalUrl,
        session: {}
      } as unknown as Request;
      const res = {
        redirect: vi.fn()
      } as unknown as Response;

      redirectUnauthenticated(req, res);

      expect(res.redirect).toHaveBeenCalledWith(expected);
      expect(req.session.returnTo).toBe(originalUrl);
    });
  });
});
