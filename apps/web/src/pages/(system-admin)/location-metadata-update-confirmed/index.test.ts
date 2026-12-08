import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as _GET } from "./index.js";

const getHandler = _GET[_GET.length - 1];

describe("location-metadata-update-confirmed page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = {
      query: {},
      session: {
        locationMetadata: {
          locationId: 123,
          locationName: "Test Court",
          locationWelshName: "Llys Prawf"
        }
      } as any
    };
    res = {
      render: vi.fn()
    };
  });

  it("should render the English confirmation and clear the location metadata session", async () => {
    await getHandler(req as Request, res as Response, vi.fn());

    expect(res.render).toHaveBeenCalledWith(
      "location-metadata-create-confirmed/index",
      expect.objectContaining({ pageTitle: "Location metadata updated", lng: "" })
    );
    expect((req.session as any).locationMetadata).toBeUndefined();
  });

  it("should render the Welsh confirmation when lng is cy", async () => {
    req.query = { lng: "cy" };

    await getHandler(req as Request, res as Response, vi.fn());

    expect(res.render).toHaveBeenCalledWith(
      "location-metadata-create-confirmed/index",
      expect.objectContaining({ pageTitle: "Metadata lleoliad wedi'i ddiweddaru", lng: "cy" })
    );
  });

  it("should render when there is no location metadata in the session", async () => {
    req.session = {} as any;

    await getHandler(req as Request, res as Response, vi.fn());

    expect(res.render).toHaveBeenCalledWith("location-metadata-create-confirmed/index", expect.objectContaining({ pageTitle: "Location metadata updated" }));
  });
});
