import type { Request, RequestHandler, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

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
  USER_ROLES: {
    SYSTEM_ADMIN: "SYSTEM_ADMIN",
    INTERNAL_ADMIN_CTSC: "INTERNAL_ADMIN_CTSC",
    INTERNAL_ADMIN_LOCAL: "INTERNAL_ADMIN_LOCAL"
  }
}));

describe("non-strategic-upload-success page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("GET", () => {
    it("should render success page when nonStrategicUploadConfirmed flag is set", async () => {
      const session = {
        nonStrategicUploadConfirmed: true
      };

      const req = {
        query: {},
        session
      } as unknown as Request;

      const res = {
        render: vi.fn(),
        redirect: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.render).toHaveBeenCalledWith(
        "non-strategic-upload-success/index",
        expect.objectContaining({
          pageTitle: "Non-strategic upload - File upload successful - Court and tribunal hearings - GOV.UK",
          title: "File Upload Successful",
          uploadedMessage: "Your file has been uploaded",
          nextStepsHeading: "What do you want to do next?",
          uploadAnotherLink: "Upload another file",
          removeFileLink: "Remove file",
          homeLink: "Home"
        })
      );
      expect(req.session.nonStrategicUploadConfirmed).toBe(true);
      expect(req.session.nonStrategicSuccessPageViewed).toBe(true);
    });

    it("should redirect to non-strategic-upload when nonStrategicUploadConfirmed flag is not set", async () => {
      const session = {};

      const req = {
        query: {},
        session
      } as unknown as Request;

      const res = {
        render: vi.fn(),
        redirect: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.redirect).toHaveBeenCalledWith("/non-strategic-upload");
      expect(res.render).not.toHaveBeenCalled();
    });

    it("should redirect to non-strategic-upload when session is undefined", async () => {
      const req = {
        query: {}
      } as unknown as Request;

      const res = {
        render: vi.fn(),
        redirect: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.redirect).toHaveBeenCalledWith("/non-strategic-upload");
      expect(res.render).not.toHaveBeenCalled();
    });

    it("should clear flags and redirect on second view", async () => {
      const session = {
        nonStrategicUploadConfirmed: true,
        nonStrategicSuccessPageViewed: true
      };

      const req = {
        query: {},
        session
      } as unknown as Request;

      const res = {
        render: vi.fn(),
        redirect: vi.fn()
      } as unknown as Response;

      await callHandler(GET, req, res);

      expect(res.redirect).toHaveBeenCalledWith("/non-strategic-upload");
      expect(req.session.nonStrategicUploadConfirmed).toBeUndefined();
      expect(req.session.nonStrategicSuccessPageViewed).toBeUndefined();
    });
  });
});
