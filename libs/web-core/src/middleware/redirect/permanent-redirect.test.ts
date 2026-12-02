import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { permanentRedirect, temporaryRedirect } from "./permanent-redirect.js";

describe("permanentRedirect", () => {
  it("should redirect with 301 to the target when there is no query string", () => {
    // Arrange
    const req = { originalUrl: "/old-page" } as Request;
    const res = { redirect: vi.fn() } as unknown as Response;

    // Act
    permanentRedirect("/new-page")(req, res, vi.fn() as NextFunction);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith(301, "/new-page");
  });

  it("should keep the query string when redirecting", () => {
    // Arrange
    const req = { originalUrl: "/old-page?userId=abc-123&lng=cy" } as Request;
    const res = { redirect: vi.fn() } as unknown as Response;

    // Act
    permanentRedirect("/new-page")(req, res, vi.fn() as NextFunction);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith(301, "/new-page?userId=abc-123&lng=cy");
  });

  it("should not carry the original path into the redirect target", () => {
    // Arrange
    const req = { originalUrl: "/evil.example.com?lng=cy" } as Request;
    const res = { redirect: vi.fn() } as unknown as Response;

    // Act
    permanentRedirect("/new-page")(req, res, vi.fn() as NextFunction);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith(301, "/new-page?lng=cy");
  });
});

describe("temporaryRedirect", () => {
  it("should redirect with 302 to the target, keeping the query string", () => {
    // Arrange
    const req = { originalUrl: "/remove-subscription?court=1&lng=cy" } as Request;
    const res = { redirect: vi.fn() } as unknown as Response;

    // Act
    temporaryRedirect("/pending-subscriptions")(req, res, vi.fn() as NextFunction);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith(302, "/pending-subscriptions?court=1&lng=cy");
  });
});
