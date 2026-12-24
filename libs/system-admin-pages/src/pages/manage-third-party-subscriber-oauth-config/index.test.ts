import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getHandler, postHandler } from "./index.js";

vi.mock("@hmcts/third-party-user", () => ({
  findThirdPartyUserById: vi.fn(),
  createKeyVaultSecretName: vi.fn((name: string, userId: string, type: string) => `${name}-${userId}-${type}`),
  getSecret: vi.fn(),
  hasOauthClientSecret: vi.fn()
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    legacyThirdPartyUser: {
      findUnique: vi.fn()
    }
  }
}));

import { prisma } from "@hmcts/postgres-prisma";
import { findThirdPartyUserById, getSecret, hasOauthClientSecret } from "@hmcts/third-party-user";

const TEMPLATE = "manage-third-party-subscriber-oauth-config/index";
const USER_ID = "00000000-0000-0000-0000-000000000001";
const CLIENT_SECRET = generateSecret();
const SESSION_SECRET = generateSecret();
const mockUser = { id: USER_ID, name: "Test Corp", createdAt: new Date(), subscriptions: [] };

const STORED_VALUES: Record<string, string> = {
  "destination-url": "https://example.com/destination",
  "token-url": "https://example.com/token",
  scope: "existing-scope",
  "client-id": "existing-client-id"
};

const VALID_BODY = {
  destinationUrl: "https://dest.example.com",
  tokenUrl: "https://token.example.com",
  scope: "openid",
  clientId: "my-client-id"
};

describe("third-party-subscribers oauth-config form page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = { query: { userId: USER_ID }, body: {}, session: {} as never };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(findThirdPartyUserById).mockResolvedValue(mockUser as never);
    vi.mocked(getSecret).mockResolvedValue(undefined);
    vi.mocked(hasOauthClientSecret).mockResolvedValue(false);
  });

  describe("getHandler", () => {
    it("should redirect to users list when no userId is given", async () => {
      // Arrange
      req.query = {};

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-subscribers");
      expect(findThirdPartyUserById).not.toHaveBeenCalled();
    });

    it("should redirect to users list when user not found", async () => {
      // Arrange
      vi.mocked(findThirdPartyUserById).mockResolvedValue(null);
      vi.mocked(prisma.legacyThirdPartyUser.findUnique).mockResolvedValue(null);

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-subscribers");
    });

    it("should render an empty form with Create button and no secret hint on first-time setup", async () => {
      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          pageTitle: "Configure OAuth credentials",
          buttonText: "Create",
          hasClientSecret: false,
          data: { destinationUrl: "", tokenUrl: "", scope: "", clientId: "" }
        })
      );
      expectNoSecretInRender();
    });

    it("should pre-populate the non-secret fields and flag the stored secret with Update button when editing", async () => {
      // Arrange
      mockStoredConfig();
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          buttonText: "Update",
          hasClientSecret: true,
          data: {
            destinationUrl: "https://example.com/destination",
            tokenUrl: "https://example.com/token",
            scope: "existing-scope",
            clientId: "existing-client-id"
          }
        })
      );
      expect(hasOauthClientSecret).toHaveBeenCalledWith("Test Corp", USER_ID);
      expectNoSecretInRender();
    });

    it("should show Update button when only the client secret is stored", async () => {
      // Arrange
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ buttonText: "Update", hasClientSecret: true }));
    });

    it("should use session values without the secret when returning from summary via Change link", async () => {
      // Arrange
      req.query = { userId: USER_ID, change: "true" };
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ clientSecret: SESSION_SECRET }) } as never;

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(getSecret).not.toHaveBeenCalled();
      expect(hasOauthClientSecret).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          buttonText: "Create",
          hasClientSecret: true,
          clientSecretHint: "You have entered a client secret. Leave this blank to keep it, or enter a new one to replace it.",
          data: {
            destinationUrl: "https://session.example.com/destination",
            tokenUrl: "https://session.example.com/token",
            scope: "session-scope",
            clientId: "session-client-id"
          }
        })
      );
      expectNoSecretInRender(SESSION_SECRET);
    });

    it("should check Key Vault for a secret when the session config holds none", async () => {
      // Arrange
      req.query = { userId: USER_ID, change: "true" };
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ isExisting: true }) } as never;
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(hasOauthClientSecret).toHaveBeenCalledWith("Test Corp", USER_ID);
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          buttonText: "Update",
          hasClientSecret: true,
          clientSecretHint: "A client secret is already set. Leave this blank to keep it, or enter a new one to replace it."
        })
      );
    });

    it("should discard a stale session config when the form is opened without the Change link", async () => {
      // Arrange
      mockStoredConfig();
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ clientSecret: SESSION_SECRET }) } as never;

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect((req.session as { thirdPartyOauthConfig?: unknown }).thirdPartyOauthConfig).toBeUndefined();
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          buttonText: "Update",
          hasClientSecret: true,
          clientSecretHint: "A client secret is already set. Leave this blank to keep it, or enter a new one to replace it.",
          data: {
            destinationUrl: "https://example.com/destination",
            tokenUrl: "https://example.com/token",
            scope: "existing-scope",
            clientId: "existing-client-id"
          }
        })
      );
      expectNoSecretInRender(SESSION_SECRET);
    });

    it("should render the form for a legacy subscriber", async () => {
      // Arrange
      vi.mocked(findThirdPartyUserById).mockResolvedValue(null);
      vi.mocked(prisma.legacyThirdPartyUser.findUnique).mockResolvedValue({ id: USER_ID, name: "Test Corp" } as never);
      mockStoredConfig();
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(prisma.legacyThirdPartyUser.findUnique).toHaveBeenCalledWith({ where: { id: USER_ID }, select: { id: true, name: true } });
      expect(hasOauthClientSecret).toHaveBeenCalledWith("Test Corp", USER_ID);
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ userId: USER_ID, buttonText: "Update", hasClientSecret: true }));
      expectNoSecretInRender();
    });

    it("should ignore session config that belongs to another subscriber", async () => {
      // Arrange
      req.query = { userId: USER_ID, change: "true" };
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ userId: "other-user", clientSecret: SESSION_SECRET }) } as never;

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          hasClientSecret: false,
          data: { destinationUrl: "", tokenUrl: "", scope: "", clientId: "" }
        })
      );
      expectNoSecretInRender(SESSION_SECRET);
    });
  });

  describe("postHandler", () => {
    it("should redirect to users list when no userId is given", async () => {
      // Arrange
      req.query = {};

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-subscribers");
      expect(findThirdPartyUserById).not.toHaveBeenCalled();
    });

    it("should redirect to users list when user not found", async () => {
      // Arrange
      vi.mocked(findThirdPartyUserById).mockResolvedValue(null);
      vi.mocked(prisma.legacyThirdPartyUser.findUnique).mockResolvedValue(null);

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-subscribers");
      expect(res.render).not.toHaveBeenCalled();
    });

    it("should re-render with all errors when every field is empty on first-time setup", async () => {
      // Arrange
      req.body = { destinationUrl: "", tokenUrl: "", scope: "", clientId: "", clientSecret: "" };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          buttonText: "Create",
          hasClientSecret: false,
          errors: [
            { text: "Enter a destination URL", href: "#destinationUrl" },
            { text: "Enter a token URL", href: "#tokenUrl" },
            { text: "Enter a scope", href: "#scope" },
            { text: "Enter a client ID", href: "#clientId" },
            { text: "Enter a client secret", href: "#clientSecret" }
          ],
          data: { destinationUrl: "", tokenUrl: "", scope: "", clientId: "" }
        })
      );
      expectNoSecretInRender();
    });

    it("should require the client secret when it is blank and none is held", async () => {
      // Arrange
      req.body = { ...VALID_BODY, clientSecret: "   " };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          errors: [{ text: "Enter a client secret", href: "#clientSecret" }]
        })
      );
      expect((req.session as Record<string, unknown>).thirdPartyOauthConfig).toBeUndefined();
    });

    it("should drop the typed secret from the re-render when another field fails validation", async () => {
      // Arrange
      req.body = { ...VALID_BODY, scope: "", clientSecret: CLIENT_SECRET };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          hasClientSecret: false,
          errors: [{ text: "Enter a scope", href: "#scope" }],
          data: { ...VALID_BODY, scope: "" }
        })
      );
      expectNoSecretInRender();
    });

    it("should flag the held secret on an error re-render so the re-enter hint shows", async () => {
      // Arrange
      mockStoredConfig();
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);
      req.body = { ...VALID_BODY, clientId: "", clientSecret: CLIENT_SECRET };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          buttonText: "Update",
          hasClientSecret: true,
          errors: [{ text: "Enter a client ID", href: "#clientId" }]
        })
      );
      expectNoSecretInRender();
    });

    it("should select the entered-secret hint on an error re-render when the session holds the secret", async () => {
      // Arrange
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ clientSecret: SESSION_SECRET }) } as never;
      req.body = { ...VALID_BODY, scope: "", clientSecret: "" };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          hasClientSecret: true,
          clientSecretHint: "You have entered a client secret. Leave this blank to keep it, or enter a new one to replace it.",
          errors: [{ text: "Enter a scope", href: "#scope" }]
        })
      );
      expectNoSecretInRender(SESSION_SECRET);
    });

    it("should still require the secret when a tampered isExisting field is posted and nothing is stored", async () => {
      // Arrange
      req.body = { ...VALID_BODY, clientSecret: "", isExisting: "true" };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          buttonText: "Create",
          hasClientSecret: false,
          errors: [{ text: "Enter a client secret", href: "#clientSecret" }]
        })
      );
    });

    it("should store trimmed values and the new secret in the session on first-time setup", async () => {
      // Arrange
      req.body = { ...VALID_BODY, destinationUrl: " https://dest.example.com ", clientSecret: ` ${CLIENT_SECRET} ` };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect((req.session as Record<string, unknown>).thirdPartyOauthConfig).toEqual({
        userId: USER_ID,
        ...VALID_BODY,
        clientSecret: CLIENT_SECRET,
        isExisting: false
      });
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-subscriber-oauth-config-summary");
    });

    it("should store the replacement secret when editing an existing config", async () => {
      // Arrange
      mockStoredConfig();
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);
      req.body = { ...VALID_BODY, clientSecret: CLIENT_SECRET };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect((req.session as Record<string, unknown>).thirdPartyOauthConfig).toEqual({
        userId: USER_ID,
        ...VALID_BODY,
        clientSecret: CLIENT_SECRET,
        isExisting: true
      });
    });

    it("should store no secret in the session when blank and only Key Vault holds one", async () => {
      // Arrange
      mockStoredConfig();
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);
      req.body = { ...VALID_BODY, clientSecret: "" };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      const sessionConfig = (req.session as Record<string, unknown>).thirdPartyOauthConfig;
      expect(sessionConfig).toEqual({ userId: USER_ID, ...VALID_BODY, isExisting: true });
      expect(sessionConfig).not.toHaveProperty("clientSecret");
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-subscriber-oauth-config-summary");
    });

    it("should keep the session secret when the field is left blank after the Change link", async () => {
      // Arrange
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ clientSecret: SESSION_SECRET }) } as never;
      req.body = { ...VALID_BODY, clientSecret: "" };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(hasOauthClientSecret).not.toHaveBeenCalled();
      expect((req.session as Record<string, unknown>).thirdPartyOauthConfig).toEqual({
        userId: USER_ID,
        ...VALID_BODY,
        clientSecret: SESSION_SECRET,
        isExisting: false
      });
      expect(res.redirect).toHaveBeenCalledWith("/manage-third-party-subscriber-oauth-config-summary");
    });

    it("should ignore a session secret held for another subscriber", async () => {
      // Arrange
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ userId: "other-user", clientSecret: SESSION_SECRET }) } as never;
      req.body = { ...VALID_BODY, clientSecret: "" };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(hasOauthClientSecret).toHaveBeenCalledWith("Test Corp", USER_ID);
      expect(res.render).toHaveBeenCalledWith(
        TEMPLATE,
        expect.objectContaining({
          errors: [{ text: "Enter a client secret", href: "#clientSecret" }]
        })
      );
      expectNoSecretInRender(SESSION_SECRET);
    });

    it("should accept a blank secret for another subscriber's session when Key Vault holds one for this subscriber", async () => {
      // Arrange
      req.session = { thirdPartyOauthConfig: buildSessionConfig({ userId: "other-user", clientSecret: SESSION_SECRET }) } as never;
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);
      req.body = { ...VALID_BODY, clientSecret: "" };

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect((req.session as Record<string, unknown>).thirdPartyOauthConfig).toEqual({ userId: USER_ID, ...VALID_BODY, isExisting: true });
    });
  });

  function expectNoSecretInRender(...secrets: string[]) {
    for (const [, context] of vi.mocked(res.render as (view: string, options: object) => void).mock.calls) {
      const renderContext = context as { data: Record<string, unknown> };
      expect(renderContext).not.toHaveProperty("clientSecret");
      expect(renderContext.data).not.toHaveProperty("clientSecret");
      for (const secret of [CLIENT_SECRET, ...secrets]) {
        expect(JSON.stringify(renderContext)).not.toContain(secret);
      }
    }
    expect(vi.mocked(getSecret).mock.calls.map(([name]) => name)).not.toContain(`Test Corp-${USER_ID}-client-secret`);
  }
});

function mockStoredConfig() {
  vi.mocked(getSecret).mockImplementation(async (name: string) => STORED_VALUES[name.replace(`Test Corp-${USER_ID}-`, "")]);
}

function buildSessionConfig(overrides: Record<string, unknown> = {}) {
  return {
    userId: USER_ID,
    destinationUrl: "https://session.example.com/destination",
    tokenUrl: "https://session.example.com/token",
    scope: "session-scope",
    clientId: "session-client-id",
    isExisting: false,
    ...overrides
  };
}

function generateSecret() {
  return randomBytes(16).toString("hex");
}
