import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as _GET, POST as _POST } from "./index.js";

const getHandler = _GET[_GET.length - 1];
const postHandler = _POST[_POST.length - 1];

// Mock dependencies
vi.mock("@hmcts/location", () => ({
  getLocationWithDetails: vi.fn()
}));

vi.mock("@hmcts/system-admin-pages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/system-admin-pages")>();
  return {
    ...actual,
    AuditLogAction: {
      DELETE_COURT: "Delete court"
    },
    validateLocationForDeletion: vi.fn(),
    performLocationDeletion: vi.fn(),
    validateDeleteCourtRadioSelection: vi.fn()
  };
});

import { getLocationWithDetails } from "@hmcts/location";
import { performLocationDeletion, validateDeleteCourtRadioSelection, validateLocationForDeletion } from "@hmcts/system-admin-pages";

describe("delete-court-reference-data-confirmation page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      query: {},
      body: {},
      session: {} as any
    };

    res = {
      render: vi.fn(),
      redirect: vi.fn()
    };
  });

  describe("getHandler", () => {
    it("should redirect to delete-court-reference-data if no session data", async () => {
      req.session = {} as any;

      await getHandler(req as Request, res as Response);

      expect(res.redirect).toHaveBeenCalledWith("/delete-court-reference-data");
    });

    it("should redirect to delete-court-reference-data if location not found", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      (getLocationWithDetails as any).mockResolvedValue(null);

      await getHandler(req as Request, res as Response);

      expect(res.redirect).toHaveBeenCalledWith("/delete-court-reference-data");
      expect((req.session as any).deleteCourt).toBeUndefined();
    });

    it("should render confirmation page with location details", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      (getLocationWithDetails as any).mockResolvedValue({
        locationId: 123,
        name: "Test Court",
        welshName: "Llys Prawf",
        regions: [{ name: "South East", welshName: "De Ddwyrain" }],
        subJurisdictions: [{ jurisdictionName: "Civil", jurisdictionWelshName: "Sifil" }]
      });

      await getHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "delete-court-reference-data-confirmation/index",
        expect.objectContaining({
          locationName: "Test Court",
          locationType: "Court",
          jurisdiction: "Civil",
          region: "South East",
          errors: undefined
        })
      );
    });

    it("should render confirmation page in Welsh", async () => {
      req.query = { lng: "cy" };
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      (getLocationWithDetails as any).mockResolvedValue({
        locationId: 123,
        name: "Test Court",
        welshName: "Llys Prawf",
        regions: [{ name: "South East", welshName: "De Ddwyrain" }],
        subJurisdictions: [{ jurisdictionName: "Civil", jurisdictionWelshName: "Sifil" }]
      });

      await getHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "delete-court-reference-data-confirmation/index",
        expect.objectContaining({
          locationName: "Llys Prawf",
          jurisdiction: "Sifil",
          region: "De Ddwyrain"
        })
      );
    });
  });

  describe("postHandler", () => {
    it("should redirect to delete-court-reference-data if no session data", async () => {
      req.session = {} as any;

      await postHandler(req as Request, res as Response);

      expect(res.redirect).toHaveBeenCalledWith("/delete-court-reference-data");
    });

    it("should show validation error when no radio selected", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      req.body = { confirmDelete: undefined };
      (validateDeleteCourtRadioSelection as any).mockReturnValue({ href: "#confirmDelete" });
      (getLocationWithDetails as any).mockResolvedValue({
        locationId: 123,
        name: "Test Court",
        welshName: "Llys Prawf",
        regions: [{ name: "South East", welshName: "De Ddwyrain" }],
        subJurisdictions: [{ jurisdictionName: "Civil", jurisdictionWelshName: "Sifil" }]
      });

      await postHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "delete-court-reference-data-confirmation/index",
        expect.objectContaining({
          errors: expect.arrayContaining([expect.objectContaining({ href: "#confirmDelete" })])
        })
      );
    });

    it("should redirect to delete-court-reference-data when user selects no", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      req.body = { confirmDelete: "no" };
      (validateDeleteCourtRadioSelection as any).mockReturnValue(null);

      await postHandler(req as Request, res as Response);

      expect(res.redirect).toHaveBeenCalledWith("/delete-court-reference-data");
      expect((req.session as any).deleteCourt).toBeUndefined();
    });

    it("should show error when location has active subscriptions", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      req.body = { confirmDelete: "yes" };
      (validateDeleteCourtRadioSelection as any).mockReturnValue(null);
      (validateLocationForDeletion as any).mockResolvedValue({
        isValid: false,
        errorCode: "ACTIVE_SUBSCRIPTIONS",
        location: {
          locationId: 123,
          name: "Test Court",
          welshName: "Llys Prawf",
          regions: [{ name: "South East", welshName: "De Ddwyrain" }],
          subJurisdictions: [{ jurisdictionName: "Civil", jurisdictionWelshName: "Sifil" }]
        }
      });

      await postHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "delete-court-reference-data-confirmation/index",
        expect.objectContaining({
          errors: expect.arrayContaining([expect.objectContaining({ text: expect.any(String) })]),
          deletionLink: expect.objectContaining({ href: "/delete-court-subscription-confirmation", text: expect.any(String) })
        })
      );
    });

    it("should show error when location has active artefacts", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      req.body = { confirmDelete: "yes" };
      (validateDeleteCourtRadioSelection as any).mockReturnValue(null);
      (validateLocationForDeletion as any).mockResolvedValue({
        isValid: false,
        errorCode: "ACTIVE_ARTEFACTS",
        location: {
          locationId: 123,
          name: "Test Court",
          welshName: "Llys Prawf",
          regions: [{ name: "South East", welshName: "De Ddwyrain" }],
          subJurisdictions: [{ jurisdictionName: "Civil", jurisdictionWelshName: "Sifil" }]
        }
      });

      await postHandler(req as Request, res as Response);

      expect(res.render).toHaveBeenCalledWith(
        "delete-court-reference-data-confirmation/index",
        expect.objectContaining({
          errors: expect.arrayContaining([expect.objectContaining({ text: expect.any(String) })]),
          deletionLink: expect.objectContaining({ href: "/delete-court-publication-confirmation", text: expect.any(String) })
        })
      );
    });

    it("should redirect to delete-court-reference-data when location validation fails and location not found", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      req.body = { confirmDelete: "yes" };
      (validateDeleteCourtRadioSelection as any).mockReturnValue(null);
      (validateLocationForDeletion as any).mockResolvedValue({
        isValid: false,
        errorCode: "LOCATION_NOT_FOUND",
        location: null
      });

      await postHandler(req as Request, res as Response);

      expect(res.redirect).toHaveBeenCalledWith("/delete-court-reference-data");
      expect((req.session as any).deleteCourt).toBeUndefined();
    });

    it("should perform deletion and redirect to success page", async () => {
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      req.body = { confirmDelete: "yes" };
      req.user = { email: "requester@example.com" } as any;
      (validateDeleteCourtRadioSelection as any).mockReturnValue(null);
      (validateLocationForDeletion as any).mockResolvedValue({
        isValid: true
      });
      (performLocationDeletion as any).mockResolvedValue(undefined);

      await postHandler(req as Request, res as Response);

      expect(performLocationDeletion).toHaveBeenCalledWith(123, "Test", "requester@example.com");
      expect(res.redirect).toHaveBeenCalledWith("/delete-court-reference-data-success");
    });

    it("should perform deletion and redirect to success page in Welsh", async () => {
      req.query = { lng: "cy" };
      req.session = { deleteCourt: { locationId: 123, name: "Test", welshName: "Prawf" } } as any;
      req.body = { confirmDelete: "yes" };
      (validateDeleteCourtRadioSelection as any).mockReturnValue(null);
      (validateLocationForDeletion as any).mockResolvedValue({
        isValid: true
      });
      (performLocationDeletion as any).mockResolvedValue(undefined);

      await postHandler(req as Request, res as Response);

      expect(res.redirect).toHaveBeenCalledWith("/delete-court-reference-data-success?lng=cy");
    });
  });
});
