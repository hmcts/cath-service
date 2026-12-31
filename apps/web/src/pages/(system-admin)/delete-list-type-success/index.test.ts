import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

async function callHandler(handlers: RequestHandler | RequestHandler[], req: Request, res: Response) {
  const chain = Array.isArray(handlers) ? handlers : [handlers];
  for (const handler of chain) {
    // Like Express, only move to the next handler when next() is called; a handler that
    // returns without calling next() ends the chain.
    const hasCalledNext = await new Promise<boolean>((resolve, reject) => {
      const next = (err?: unknown) => (err ? reject(err) : resolve(true));
      Promise.resolve(handler(req, res, next))
        .then(() => resolve(false))
        .catch(reject);
    });
    if (!hasCalledNext) return;
  }
}

vi.mock("@hmcts/auth", () => ({
  requireRole: () => (_req: Request, _res: Response, next: () => void) => next(),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

const { GET } = await import("./index.js");

describe("delete-list-type-success page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("GET", () => {
    it("should render page with English content", async () => {
      const req = { query: {} } as unknown as Request;
      const res = {
        render: vi.fn(),
        setHeader: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.render).toHaveBeenCalledWith("delete-list-type-success/index", expect.objectContaining({ t: expect.any(Object) }));
    });

    it("should set Cache-Control header to prevent caching", async () => {
      const req = { query: {} } as unknown as Request;
      const res = {
        render: vi.fn(),
        setHeader: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, no-cache, must-revalidate, private");
    });

    it("should set Pragma header to no-cache", async () => {
      const req = { query: {} } as unknown as Request;
      const res = {
        render: vi.fn(),
        setHeader: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.setHeader).toHaveBeenCalledWith("Pragma", "no-cache");
    });

    it("should set Expires header to 0", async () => {
      const req = { query: {} } as unknown as Request;
      const res = {
        render: vi.fn(),
        setHeader: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.setHeader).toHaveBeenCalledWith("Expires", "0");
    });

    it("should set all cache headers correctly", async () => {
      const req = { query: {} } as unknown as Request;
      const res = {
        render: vi.fn(),
        setHeader: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.setHeader).toHaveBeenCalledTimes(3);
      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, no-cache, must-revalidate, private");
      expect(res.setHeader).toHaveBeenCalledWith("Pragma", "no-cache");
      expect(res.setHeader).toHaveBeenCalledWith("Expires", "0");
    });
  });
});
