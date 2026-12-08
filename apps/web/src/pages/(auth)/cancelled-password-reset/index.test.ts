import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET } from "./index.js";

describe("cancelled-password-reset page", () => {
  describe("GET", () => {
    it("should render the page with English and Welsh content", async () => {
      // Arrange
      const res = { render: vi.fn() } as unknown as Response;

      // Act
      await GET({} as Request, res);

      // Assert
      expect(res.render).toHaveBeenCalledWith("cancelled-password-reset/index", { en, cy });
    });
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
