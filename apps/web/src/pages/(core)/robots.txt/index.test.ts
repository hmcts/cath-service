import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

describe("robots.txt", () => {
  it("should send the crawler rules as plain text", async () => {
    // Arrange
    const res = { type: vi.fn().mockReturnThis(), send: vi.fn() } as unknown as Response;

    // Act
    await GET({} as Request, res);

    // Assert
    expect(res.type).toHaveBeenCalledWith("text/plain");
    expect(res.send).toHaveBeenCalledWith("User-agent: *\nAllow: /$\nAllow: /assets/\nDisallow: /");
  });
});
