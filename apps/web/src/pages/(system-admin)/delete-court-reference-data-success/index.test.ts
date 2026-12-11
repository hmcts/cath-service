import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as _GET } from "./index.js";

const getHandler = _GET[_GET.length - 1];

describe("delete-court-reference-data-success page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      query: {},
      session: {} as any
    };

    res = {
      render: vi.fn()
    };
  });

  it("should render success page and clear session", async () => {
    req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;

    await getHandler(req as Request, res as Response);

    expect((req.session as any).deleteCourt).toBeUndefined();
    expect(res.render).toHaveBeenCalledWith("delete-court-reference-data-success/index", expect.any(Object));
  });

  it("should render success page in Welsh", async () => {
    req.query = { lng: "cy" };
    req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;

    await getHandler(req as Request, res as Response);

    expect((req.session as any).deleteCourt).toBeUndefined();
    expect(res.render).toHaveBeenCalledWith("delete-court-reference-data-success/index", expect.any(Object));
  });

  it("should handle empty session gracefully", async () => {
    req.session = {} as any;

    await getHandler(req as Request, res as Response);

    expect(res.render).toHaveBeenCalledWith("delete-court-reference-data-success/index", expect.any(Object));
  });
});
