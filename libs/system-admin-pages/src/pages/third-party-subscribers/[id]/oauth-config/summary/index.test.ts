import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getHandler, postHandler } from "./index.js";

vi.mock("@hmcts/third-party-user", () => ({
  findThirdPartyUserById: vi.fn(),
  createKeyVaultSecretName: vi.fn((name: string, userId: string, type: string) => `${name}-${userId}-${type}`),
  setSecret: vi.fn(),
  hasOauthClientSecret: vi.fn()
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    legacyThirdPartyUser: {
      findUnique: vi.fn()
    }
  }
}));

import { findThirdPartyUserById, hasOauthClientSecret, setSecret } from "@hmcts/third-party-user";

const CLIENT_SECRET = generateSecret();
const mockUser = { id: "00000000-0000-0000-0000-000000000001", name: "Test Corp", createdAt: new Date(), subscriptions: [] };

const mockOauthConfig = {
  userId: "00000000-0000-0000-0000-000000000001",
  destinationUrl: "https://dest.example.com",
  tokenUrl: "https://token.example.com",
  scope: "openid",
  clientId: "my-client-id",
  clientSecret: CLIENT_SECRET
};

describe("third-party-subscribers oauth-config summary page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    req = {
      query: {},
      body: {},
      session: { thirdPartyOauthConfig: mockOauthConfig } as never,
      params: { id: "00000000-0000-0000-0000-000000000001" }
    };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
  });

  describe("getHandler", () => {
    it("should redirect to form when no session config", async () => {
      // Arrange
      req.session = {} as never;

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/third-party-subscribers/00000000-0000-0000-0000-000000000001/oauth-config");
    });

    it("should redirect to form when session userId does not match", async () => {
      // Arrange
      req.session = { thirdPartyOauthConfig: { ...mockOauthConfig, userId: "other-user" } } as never;

      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/third-party-subscribers/00000000-0000-0000-0000-000000000001/oauth-config");
    });

    it("should render summary page with the non-secret config from session", async () => {
      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "third-party-subscribers/[id]/oauth-config/summary/index",
        expect.objectContaining({
          pageTitle: "Check your answers",
          config: {
            destinationUrl: "https://dest.example.com",
            tokenUrl: "https://token.example.com",
            scope: "openid",
            clientId: "my-client-id"
          }
        })
      );
    });

    it("should never pass the client secret to the template", async () => {
      // Act
      await getHandler(req as Request, res as Response);

      // Assert
      const [, context] = vi.mocked(res.render as (view: string, options: object) => void).mock.calls[0];
      expect((context as { config: object }).config).not.toHaveProperty("clientSecret");
      expect(JSON.stringify(context)).not.toContain(CLIENT_SECRET);
    });
  });

  describe("postHandler", () => {
    it("should redirect to form when no session config", async () => {
      // Arrange
      req.session = {} as never;

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/third-party-subscribers/00000000-0000-0000-0000-000000000001/oauth-config");
    });

    it("should redirect to users list when user not found", async () => {
      // Arrange
      vi.mocked(findThirdPartyUserById).mockResolvedValue(null);

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/third-party-subscribers");
    });

    it("should write all secrets to Key Vault", async () => {
      // Arrange
      vi.mocked(findThirdPartyUserById).mockResolvedValue(mockUser as never);
      vi.mocked(setSecret).mockResolvedValue(undefined);

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-destination-url", "https://dest.example.com");
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-token-url", "https://token.example.com");
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-scope", "openid");
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-client-id", "my-client-id");
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-client-secret", CLIENT_SECRET);
      expect(hasOauthClientSecret).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/third-party-subscribers/00000000-0000-0000-0000-000000000001/oauth-config/success");
    });

    it("should keep the stored client secret when the session holds none", async () => {
      // Arrange
      const { clientSecret: _clientSecret, ...configWithoutSecret } = mockOauthConfig;
      req.session = { thirdPartyOauthConfig: configWithoutSecret } as never;
      vi.mocked(findThirdPartyUserById).mockResolvedValue(mockUser as never);
      vi.mocked(hasOauthClientSecret).mockResolvedValue(true);
      vi.mocked(setSecret).mockResolvedValue(undefined);

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(hasOauthClientSecret).toHaveBeenCalledWith("Test Corp", "00000000-0000-0000-0000-000000000001");
      expect(setSecret).toHaveBeenCalledTimes(4);
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-destination-url", "https://dest.example.com");
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-token-url", "https://token.example.com");
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-scope", "openid");
      expect(setSecret).toHaveBeenCalledWith("Test Corp-00000000-0000-0000-0000-000000000001-client-id", "my-client-id");
      expect(vi.mocked(setSecret).mock.calls.map(([name]) => name)).not.toContain("Test Corp-00000000-0000-0000-0000-000000000001-client-secret");
      expect(res.redirect).toHaveBeenCalledWith("/third-party-subscribers/00000000-0000-0000-0000-000000000001/oauth-config/success");
    });

    it("should redirect to the form without saving when no client secret is held anywhere", async () => {
      // Arrange
      const { clientSecret: _clientSecret, ...configWithoutSecret } = mockOauthConfig;
      req.session = { thirdPartyOauthConfig: configWithoutSecret } as never;
      vi.mocked(findThirdPartyUserById).mockResolvedValue(mockUser as never);
      vi.mocked(hasOauthClientSecret).mockResolvedValue(false);

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(setSecret).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/third-party-subscribers/00000000-0000-0000-0000-000000000001/oauth-config");
      expect((req.session as { thirdPartyOauthConfig?: unknown }).thirdPartyOauthConfig).toEqual(configWithoutSecret);
      expect(req.auditMetadata).toBeUndefined();
    });

    it("should clear session data after saving", async () => {
      // Arrange
      vi.mocked(findThirdPartyUserById).mockResolvedValue(mockUser as never);
      vi.mocked(setSecret).mockResolvedValue(undefined);

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect((req.session as { thirdPartyOauthConfig?: unknown }).thirdPartyOauthConfig).toBeUndefined();
    });

    it("should set audit metadata on save", async () => {
      // Arrange
      vi.mocked(findThirdPartyUserById).mockResolvedValue(mockUser as never);
      vi.mocked(setSecret).mockResolvedValue(undefined);

      // Act
      await postHandler(req as Request, res as Response);

      // Assert
      expect(req.auditMetadata).toMatchObject({
        shouldLog: true,
        action: "Update third party OAuth config",
        entityInfo: "Name: Test Corp, ID: 00000000-0000-0000-0000-000000000001"
      });
    });
  });
});

function generateSecret() {
  return randomBytes(16).toString("hex");
}
