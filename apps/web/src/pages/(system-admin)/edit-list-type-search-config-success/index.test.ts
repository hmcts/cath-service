import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as _GET } from "./index.js";

const getHandler = _GET[_GET.length - 1];

describe("edit-list-type-search-config-success page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      query: {}
    };

    res = {
      render: vi.fn()
    };
  });

  describe("GET", () => {
    it("should render success page in English", async () => {
      await getHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "edit-list-type-search-config-success/index",
        expect.objectContaining({
          pageTitle: "List type search configuration updated",
          heading: "List type search configuration updated",
          body: "What do you want to do next?",
          returnLink: "Manage list types"
        })
      );
    });
  });
});
