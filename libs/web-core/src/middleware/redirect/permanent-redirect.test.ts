import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { permanentRedirect, temporaryRedirect } from "./permanent-redirect.js";

describe("permanentRedirect", () => {
  it.each([
    { name: "redirect with 301 to the target when there is no query string", originalUrl: "/old-page", expected: "/new-page" },
    { name: "keep the query string when redirecting", originalUrl: "/old-page?userId=abc-123&lng=cy", expected: "/new-page?userId=abc-123&lng=cy" },
    { name: "not carry the original path into the redirect target", originalUrl: "/evil.example.com?lng=cy", expected: "/new-page?lng=cy" }
  ])("should $name", ({ originalUrl, expected }) => {
    // Arrange
    const req = { originalUrl } as Request;
    const res = { redirect: vi.fn() } as unknown as Response;

    // Act
    permanentRedirect("/new-page")(req, res, vi.fn() as NextFunction);

    // Assert
    expect(res.redirect).toHaveBeenCalledWith(301, expected);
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
