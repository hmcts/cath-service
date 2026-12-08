import { errorViewsCy, errorViewsEn } from "@hmcts/web-core";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

describe("not-found page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    req = {};
    res = {
      status: vi.fn().mockReturnThis(),
      render: vi.fn(),
      locals: { locale: "en" }
    };
  });

  describe("GET", () => {
    it("should render the 404 error page with a 404 status", async () => {
      // Act
      await GET(req as Request, res as Response);

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404", {
        en: errorViewsEn.error404,
        cy: errorViewsCy.error404,
        t: errorViewsEn.error404
      });
    });

    it("should use Welsh content when the locale is cy", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await GET(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith("errors/404", expect.objectContaining({ t: errorViewsCy.error404 }));
    });
  });
});
