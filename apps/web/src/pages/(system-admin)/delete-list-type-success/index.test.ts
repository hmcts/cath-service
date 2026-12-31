import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

async function callHandler(handlers: RequestHandler | RequestHandler[], req: Request, res: Response) {
  if (Array.isArray(handlers)) {
    for (const handler of handlers) {
      await new Promise<void>((resolve, reject) => {
        const next = (err?: any) => (err ? reject(err) : resolve());
        const result = handler(req, res, next);
        if (result instanceof Promise) {
          result.then(() => resolve()).catch(reject);
        }
      });
    }
  } else {
    const result = handlers(req, res, () => {});
    if (result instanceof Promise) await result;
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

    it.each([
      { header: "Cache-Control", value: "no-store, no-cache, must-revalidate, private" },
      { header: "Pragma", value: "no-cache" },
      { header: "Expires", value: "0" }
    ])("should set the $header header to $value", async ({ header, value }) => {
      const req = { query: {} } as unknown as Request;
      const res = {
        render: vi.fn(),
        setHeader: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.setHeader).toHaveBeenCalledWith(header, value);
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
