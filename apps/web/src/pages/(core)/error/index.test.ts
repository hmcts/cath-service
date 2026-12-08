import { errorViewsCy, errorViewsEn } from "@hmcts/web-core";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

describe("error page", () => {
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
    it("should render the 500 error page with a 500 status", async () => {
      // Act
      await GET(req as Request, res as Response);

      // Assert
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.render).toHaveBeenCalledWith("errors/500", {
        en: errorViewsEn.error500,
        cy: errorViewsCy.error500,
        t: errorViewsEn.error500
      });
    });

    it("should use Welsh content when the locale is cy", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await GET(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith("errors/500", expect.objectContaining({ t: errorViewsCy.error500 }));
    });
  });
});
