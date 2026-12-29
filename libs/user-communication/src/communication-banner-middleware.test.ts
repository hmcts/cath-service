import type { NextFunction, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { communicationBannerMiddleware } from "./communication-banner-middleware.js";
import { getAllUsersMessages } from "./user-communication/service.js";

vi.mock("./user-communication/service.js", () => ({
  getAllUsersMessages: vi.fn()
}));

describe("communicationBannerMiddleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should set the all-users messages for the current locale and call next", async () => {
    // Arrange
    vi.mocked(getAllUsersMessages).mockResolvedValue(["Cynnal a chadw heno"]);
    const res = { locals: { locale: "cy" } } as unknown as Response;
    const next = vi.fn() as NextFunction;

    // Act
    await communicationBannerMiddleware()({} as Request, res, next);

    // Assert
    expect(getAllUsersMessages).toHaveBeenCalledWith("cy");
    expect(res.locals.communicationMessages).toEqual(["Cynnal a chadw heno"]);
    expect(next).toHaveBeenCalledWith();
  });

  it("should default to English when no locale is set", async () => {
    // Arrange
    vi.mocked(getAllUsersMessages).mockResolvedValue([]);
    const res = { locals: {} } as unknown as Response;
    const next = vi.fn() as NextFunction;

    // Act
    await communicationBannerMiddleware()({} as Request, res, next);

    // Assert
    expect(getAllUsersMessages).toHaveBeenCalledWith("en");
  });

  it("should set an empty list and still call next when no messages can be loaded", async () => {
    // Arrange
    vi.mocked(getAllUsersMessages).mockResolvedValue([]);
    const res = { locals: { locale: "en" } } as unknown as Response;
    const next = vi.fn() as NextFunction;

    // Act
    await communicationBannerMiddleware()({} as Request, res, next);

    // Assert
    expect(res.locals.communicationMessages).toEqual([]);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
