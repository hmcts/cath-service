import { requireRole } from "@hmcts/auth";
import { getCommunication, removeCommunication, type UserCommunicationSummary } from "@hmcts/user-communication";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => (_req: Request, _res: Response, next: () => void) => next()),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { DELETE_USER_COMMUNICATION: "Delete user communication" }
}));

vi.mock("@hmcts/user-communication", () => ({
  getCommunication: vi.fn(),
  removeCommunication: vi.fn(),
  formatCommunicationType: vi.fn((type: string, locale: string) => `${type}-${locale}`),
  formatTargets: vi.fn((targets: { value: string }[]) => targets.map((target) => `target ${target.value}`))
}));

const ROLE_GUARD_CALLS = [...vi.mocked(requireRole).mock.calls];
const ID = "0b8f7e9c-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const TEMPLATE = "user-communication-delete/index";

const COMMUNICATION: UserCommunicationSummary = {
  id: ID,
  communicationType: "VENUE",
  message: "Court closed",
  welshMessage: null,
  userRoles: [],
  userProvenances: [],
  locationIds: [12],
  subJurisdictionIds: [],
  createdAt: new Date(),
  updatedAt: new Date(),
  targets: [{ kind: "location", value: "12", name: "Court", welshName: "Llys", isFound: true }]
};

describe("user-communication-delete page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let session: Record<string, unknown>;

  beforeEach(() => {
    vi.clearAllMocks();
    session = {};
    req = { query: { id: ID }, body: {}, session: session as unknown as Request["session"] };
    res = { render: vi.fn(), redirect: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
    vi.mocked(getCommunication).mockResolvedValue(COMMUNICATION);
  });

  it("should restrict GET and POST to system admins only", () => {
    expect(ROLE_GUARD_CALLS).toEqual([[["SYSTEM_ADMIN"]], [["SYSTEM_ADMIN"]]]);
    expect(GET).toHaveLength(2);
    expect(POST).toHaveLength(2);
  });

  describe("GET", () => {
    const handler = GET[GET.length - 1];

    it("should render a summary of the communication", async () => {
      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getCommunication).toHaveBeenCalledWith(ID);
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, {
        en,
        cy,
        t: en,
        communication: { type: "VENUE-en", targets: ["target 12"], message: "Court closed", welshMessage: null },
        errors: undefined,
        radioError: undefined
      });
    });

    it("should render Welsh content when the locale is Welsh", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ t: cy, communication: expect.objectContaining({ type: "VENUE-cy" }) }));
    });

    it("should return 404 when no id is given", async () => {
      // Arrange
      req.query = {};

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getCommunication).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404");
    });

    it("should return 404 when the communication does not exist or the id is invalid", async () => {
      // Arrange
      vi.mocked(getCommunication).mockResolvedValue(null);

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe("POST", () => {
    const handler = POST[POST.length - 1];

    it("should re-render with an error when nothing is selected", async () => {
      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          errors: [{ text: en.noSelectionError, href: "#confirmation" }],
          radioError: { text: en.noSelectionError }
        })
      );
      expect(removeCommunication).not.toHaveBeenCalled();
    });

    it("should treat an unexpected value as no selection", async () => {
      // Arrange
      req.body = { confirmation: "maybe" };

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ radioError: { text: en.noSelectionError } }));
      expect(removeCommunication).not.toHaveBeenCalled();
    });

    it("should return to the list without deleting when no is selected", async () => {
      // Arrange
      req.body = { confirmation: "no" };
      res.locals = { locale: "cy" };

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/user-communication-management?lng=cy");
      expect(removeCommunication).not.toHaveBeenCalled();
      expect(req.auditMetadata).toBeUndefined();
    });

    it("should delete, record the operation and audit, then redirect when yes is selected", async () => {
      // Arrange
      req.body = { confirmation: "yes" };
      vi.mocked(removeCommunication).mockResolvedValue(true);

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(removeCommunication).toHaveBeenCalledWith(ID);
      expect(session.userCommunication).toEqual({ operation: "deleted" });
      expect(req.auditMetadata).toEqual({ shouldLog: true, action: "Delete user communication", entityInfo: `ID: ${ID}, Type: VENUE` });
      expect(res.redirect).toHaveBeenCalledWith("/user-communication-success");
    });

    it("should keep the Welsh locale on the success redirect", async () => {
      // Arrange
      req.body = { confirmation: "yes" };
      res.locals = { locale: "cy" };
      vi.mocked(removeCommunication).mockResolvedValue(true);

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/user-communication-success?lng=cy");
    });

    it("should return 404 when the communication was deleted by someone else", async () => {
      // Arrange
      req.body = { confirmation: "yes" };
      vi.mocked(removeCommunication).mockResolvedValue(false);

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(session.userCommunication).toBeUndefined();
      expect(req.auditMetadata).toBeUndefined();
    });

    it("should return 404 when the communication no longer exists", async () => {
      // Arrange
      req.body = { confirmation: "yes" };
      vi.mocked(getCommunication).mockResolvedValue(null);

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(removeCommunication).not.toHaveBeenCalled();
    });
  });
});
