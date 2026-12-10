import { requireRole } from "@hmcts/auth";
import { communicationFormValues, getCommunication, saveCommunication, type UserCommunicationSummary } from "@hmcts/user-communication";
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
  AuditLogAction: {
    CREATE_USER_COMMUNICATION: "Create user communication",
    UPDATE_USER_COMMUNICATION: "Update user communication"
  }
}));

vi.mock("@hmcts/user-communication", () => ({
  MAX_MESSAGE_LENGTH: 1000,
  getCommunication: vi.fn(),
  saveCommunication: vi.fn(),
  communicationFormValues: vi.fn(),
  getSubJurisdictionOptions: vi.fn(async (locale: string) => [{ value: "3", text: `Civil ${locale}` }]),
  typeOptions: vi.fn((locale: string) => [{ value: "ALL_USERS", text: `All ${locale}` }]),
  roleOptions: vi.fn(() => [{ value: "VERIFIED", text: "Verified" }]),
  provenanceOptions: vi.fn(() => [{ value: "SSO", text: "SSO" }])
}));

const ROLE_GUARD_CALLS = [...vi.mocked(requireRole).mock.calls];
const ID = "0b8f7e9c-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const TEMPLATE = "user-communication-details/index";

const SUBMITTED_VALUES = {
  communicationType: "VENUE",
  message: "",
  welshMessage: "",
  userRoles: [],
  userProvenances: [],
  locationIds: "99",
  subJurisdictionIds: []
};

describe("user-communication-details page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let session: Record<string, unknown>;

  beforeEach(() => {
    vi.clearAllMocks();
    session = {};
    req = { query: {}, body: {}, session: session as unknown as Request["session"] };
    res = { render: vi.fn(), redirect: vi.fn(), status: vi.fn().mockReturnThis(), locals: { locale: "en" } };
  });

  it("should restrict GET and POST to system admins only", () => {
    expect(ROLE_GUARD_CALLS).toEqual([[["SYSTEM_ADMIN"]], [["SYSTEM_ADMIN"]]]);
    expect(GET).toHaveLength(2);
    expect(POST).toHaveLength(2);
  });

  describe("GET", () => {
    const handler = GET[GET.length - 1];

    it("should render an empty add form when no id is given", async () => {
      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getCommunication).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          en,
          cy,
          t: en,
          title: en.addTitle,
          isChange: false,
          values: expect.objectContaining({ communicationType: "", locationIds: "" }),
          typeItems: [{ value: "ALL_USERS", text: "All en" }],
          subJurisdictionItems: [{ value: "3", text: "Civil en" }],
          maxMessageLength: 1000,
          errors: undefined,
          fieldErrors: {}
        })
      );
    });

    it("should prefill the change form from the stored communication", async () => {
      // Arrange
      req.query = { id: ID };
      const communication = { id: ID } as UserCommunicationSummary;
      const values = { ...SUBMITTED_VALUES, message: "Stored" };
      vi.mocked(getCommunication).mockResolvedValue(communication);
      vi.mocked(communicationFormValues).mockReturnValue(values);

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getCommunication).toHaveBeenCalledWith(ID);
      expect(communicationFormValues).toHaveBeenCalledWith(communication);
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ title: en.changeTitle, isChange: true, values }));
    });

    it("should return 404 when the communication does not exist or the id is invalid", async () => {
      // Arrange
      req.query = { id: "not-a-uuid" };
      vi.mocked(getCommunication).mockResolvedValue(null);

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404");
    });

    it("should render Welsh content when the locale is Welsh", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({ t: cy, title: cy.addTitle, typeItems: [{ value: "ALL_USERS", text: "All cy" }] })
      );
    });
  });

  describe("POST", () => {
    const handler = POST[POST.length - 1];

    it("should create a communication, record the operation and audit, then redirect", async () => {
      // Arrange
      req.body = { communicationType: "ALL_USERS", message: "Hello" };
      vi.mocked(saveCommunication).mockResolvedValue({ status: "saved", id: ID, communicationType: "ALL_USERS" });

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(saveCommunication).toHaveBeenCalledWith(req.body, undefined);
      expect(session.userCommunication).toEqual({ operation: "created" });
      expect(req.auditMetadata).toEqual({ shouldLog: true, action: "Create user communication", entityInfo: `ID: ${ID}, Type: ALL_USERS` });
      expect(res.redirect).toHaveBeenCalledWith("/user-communication-success");
    });

    it("should update the communication when an id is given", async () => {
      // Arrange
      req.query = { id: ID };
      req.body = { communicationType: "VENUE", message: "Hello", locationIds: "12" };
      vi.mocked(saveCommunication).mockResolvedValue({ status: "saved", id: ID, communicationType: "VENUE" });

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(saveCommunication).toHaveBeenCalledWith(req.body, ID);
      expect(session.userCommunication).toEqual({ operation: "updated" });
      expect(req.auditMetadata).toEqual(expect.objectContaining({ action: "Update user communication" }));
    });

    it("should keep the Welsh locale on the success redirect", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(saveCommunication).mockResolvedValue({ status: "saved", id: ID, communicationType: "ALL_USERS" });

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/user-communication-success?lng=cy");
    });

    it("should re-render with mapped errors and the submitted values when validation fails", async () => {
      // Arrange
      vi.mocked(saveCommunication).mockResolvedValue({
        status: "invalid",
        errors: [
          { field: "locationIds", code: "locationsNotFound", values: ["99", "100"] },
          { field: "message", code: "messageRequired" }
        ],
        values: SUBMITTED_VALUES
      });

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          isChange: false,
          values: SUBMITTED_VALUES,
          errors: [
            { text: "No court or tribunal found for location ID 99, 100", href: "#locationIds" },
            { text: en.errorMessages.messageRequired, href: "#message" }
          ],
          fieldErrors: {
            locationIds: { text: "No court or tribunal found for location ID 99, 100" },
            message: { text: en.errorMessages.messageRequired }
          }
        })
      );
      expect(req.auditMetadata).toBeUndefined();
      expect(session.userCommunication).toBeUndefined();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it("should show Welsh error messages when the locale is Welsh", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      req.query = { id: ID };
      vi.mocked(saveCommunication).mockResolvedValue({
        status: "invalid",
        errors: [{ field: "communicationType", code: "typeRequired" }],
        values: SUBMITTED_VALUES
      });

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          title: cy.changeTitle,
          isChange: true,
          errors: [{ text: cy.errorMessages.typeRequired, href: "#communicationType" }]
        })
      );
    });

    it("should return 404 when the communication was deleted before the update", async () => {
      // Arrange
      req.query = { id: ID };
      vi.mocked(saveCommunication).mockResolvedValue({ status: "notFound" });

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404");
      expect(req.auditMetadata).toBeUndefined();
      expect(session.userCommunication).toBeUndefined();
    });
  });
});
