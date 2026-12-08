import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/system-admin-pages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/system-admin-pages")>();
  return {
    ...actual,
    AuditLogAction: {
      DELETE_THIRD_PARTY_USER: "Delete third party user"
    },
    findThirdPartyUserById: vi.fn(),
    deleteThirdPartyUser: vi.fn(),
    validateThirdPartyUserRadioSelection: vi.fn()
  };
});

import { deleteThirdPartyUser, findThirdPartyUserById, validateThirdPartyUserRadioSelection } from "@hmcts/system-admin-pages";

describe("delete-third-party-user-confirmation page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      query: {},
      body: {},
      session: {} as any,
      auditMetadata: undefined as any
    };

    res = {
      render: vi.fn(),
      redirect: vi.fn()
    };
  });

  describe("GET", () => {
    it("should redirect to manage users page when no userId provided", async () => {
      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-users");
    });

    it("should redirect to manage users page with Welsh locale when no userId", async () => {
      req.query = { lng: "cy" };
      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-users?lng=cy");
    });

    it("should render error when user not found", async () => {
      req.query = { userId: "non-existent-id" };
      (findThirdPartyUserById as any).mockResolvedValue(null);

      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).toHaveBeenCalledWith(
        "delete-third-party-user-confirmation/index",
        expect.objectContaining({
          errors: expect.arrayContaining([expect.objectContaining({ text: expect.any(String) })])
        })
      );
    });

    it("should render delete confirmation page with user data", async () => {
      req.query = { userId: "00000000-0000-0000-0000-000000000001" };
      const mockUser = { id: "00000000-0000-0000-0000-000000000001", name: "Test User" };
      (findThirdPartyUserById as any).mockResolvedValue(mockUser);

      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(findThirdPartyUserById).toHaveBeenCalledWith("00000000-0000-0000-0000-000000000001");
      expect(res.render).toHaveBeenCalledWith(
        "delete-third-party-user-confirmation/index",
        expect.objectContaining({
          userName: "Test User",
          errors: undefined
        })
      );
    });

    it("should store user info in session", async () => {
      req.query = { userId: "00000000-0000-0000-0000-000000000001" };
      const mockUser = { id: "00000000-0000-0000-0000-000000000001", name: "Test User" };
      (findThirdPartyUserById as any).mockResolvedValue(mockUser);

      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect((req.session as any).deleteThirdPartyUser).toEqual({
        userId: "00000000-0000-0000-0000-000000000001",
        userName: "Test User"
      });
    });

    it("should render page in Welsh", async () => {
      req.query = { userId: "00000000-0000-0000-0000-000000000001", lng: "cy" };
      const mockUser = { id: "00000000-0000-0000-0000-000000000001", name: "Test User" };
      (findThirdPartyUserById as any).mockResolvedValue(mockUser);

      const handler = GET[GET.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).toHaveBeenCalledWith(
        "delete-third-party-user-confirmation/index",
        expect.objectContaining({
          userName: "Test User"
        })
      );
    });
  });

  describe("POST", () => {
    it("should redirect to manage users page when no session data", async () => {
      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-users");
    });

    it("should redirect with Welsh locale when no session data", async () => {
      req.query = { lng: "cy" };
      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-users?lng=cy");
    });

    it("should show validation error when no radio selected", async () => {
      (req.session as any).deleteThirdPartyUser = {
        userId: "00000000-0000-0000-0000-000000000001",
        userName: "Test User"
      };
      req.body = {};
      (validateThirdPartyUserRadioSelection as any).mockReturnValue({ href: "#confirmDelete" });

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.render).toHaveBeenCalledWith(
        "delete-third-party-user-confirmation/index",
        expect.objectContaining({
          userName: "Test User",
          errors: expect.arrayContaining([expect.objectContaining({ href: "#confirmDelete" })])
        })
      );
    });

    it("should redirect to manage user page when user selects no", async () => {
      (req.session as any).deleteThirdPartyUser = {
        userId: "00000000-0000-0000-0000-000000000001",
        userName: "Test User"
      };
      req.body = { confirmDelete: "no" };
      (validateThirdPartyUserRadioSelection as any).mockReturnValue(null);

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(deleteThirdPartyUser).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-users/view?userId=00000000-0000-0000-0000-000000000001");
      expect((req.session as any).deleteThirdPartyUser).toBeUndefined();
    });

    it("should redirect to manage user page with Welsh locale when user selects no", async () => {
      req.query = { lng: "cy" };
      (req.session as any).deleteThirdPartyUser = {
        userId: "00000000-0000-0000-0000-000000000001",
        userName: "Test User"
      };
      req.body = { confirmDelete: "no" };
      (validateThirdPartyUserRadioSelection as any).mockReturnValue(null);

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-users/view?userId=00000000-0000-0000-0000-000000000001&lng=cy");
    });

    it("should delete user and redirect to success page when confirmed", async () => {
      (req.session as any).deleteThirdPartyUser = {
        userId: "00000000-0000-0000-0000-000000000001",
        userName: "Test User"
      };
      req.body = { confirmDelete: "yes" };
      (validateThirdPartyUserRadioSelection as any).mockReturnValue(null);
      (deleteThirdPartyUser as any).mockResolvedValue(undefined);

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(deleteThirdPartyUser).toHaveBeenCalledWith("00000000-0000-0000-0000-000000000001");
      expect(res.redirect).toHaveBeenCalledWith("/delete-third-party-user-success");
      expect((req.session as any).deleteThirdPartyUser).toBeUndefined();
    });

    it("should redirect to success page with Welsh locale after deletion", async () => {
      req.query = { lng: "cy" };
      (req.session as any).deleteThirdPartyUser = {
        userId: "00000000-0000-0000-0000-000000000001",
        userName: "Test User"
      };
      req.body = { confirmDelete: "yes" };
      (validateThirdPartyUserRadioSelection as any).mockReturnValue(null);
      (deleteThirdPartyUser as any).mockResolvedValue(undefined);

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(res.redirect).toHaveBeenCalledWith("/delete-third-party-user-success?lng=cy");
    });

    it("should set audit metadata on deletion", async () => {
      (req.session as any).deleteThirdPartyUser = {
        userId: "00000000-0000-0000-0000-000000000001",
        userName: "Test User"
      };
      req.body = { confirmDelete: "yes" };
      (validateThirdPartyUserRadioSelection as any).mockReturnValue(null);
      (deleteThirdPartyUser as any).mockResolvedValue(undefined);

      const handler = POST[POST.length - 1];
      await handler(req as Request, res as Response, vi.fn());

      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Delete third party user",
        entityInfo: "ID: 00000000-0000-0000-0000-000000000001, Name: Test User"
      });
    });
  });
});
