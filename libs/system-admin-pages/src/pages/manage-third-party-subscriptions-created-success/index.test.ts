import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getHandler } from "./index.js";

describe("third-party subscriber subscriptions success page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: { userId: "00000000-0000-0000-0000-000000000001" }, body: {}, session: {} as never };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
  });

  describe("getHandler", () => {
    it("should render the success page in English", async () => {
      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "manage-third-party-subscriptions-created-success/index",
        expect.objectContaining({ panelTitle: "Third Party Subscriptions Updated" })
      );
    });

    it("should render the success page in Welsh", async () => {
      // Arrange
      (res as any).locals = { locale: "cy" };

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "manage-third-party-subscriptions-created-success/index",
        expect.objectContaining({ panelTitle: "Diweddarwyd Tanysgrifiadau Trydydd Parti" })
      );
    });
  });
});
