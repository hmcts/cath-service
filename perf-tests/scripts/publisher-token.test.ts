import { randomBytes } from "node:crypto";
import { requestAccessToken } from "@hmcts/outbound-http";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPublisherToken } from "./publisher-token.js";

vi.mock("@hmcts/outbound-http", () => ({ requestAccessToken: vi.fn() }));

const ACCESS_TOKEN = randomBytes(16).toString("hex");
const CLIENT_SECRET = randomBytes(16).toString("hex");
const ENVIRONMENT = { AZURE_TENANT_ID: "tenant-id", CATH_SERVICE_API_CLIENT_ID: "client-id", CATH_SERVICE_API_CLIENT_SECRET: CLIENT_SECRET };

describe("fetchPublisherToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should request a client_credentials token for the API's own scope and return it", async () => {
    // Arrange
    vi.mocked(requestAccessToken).mockResolvedValue({ kind: "token", accessToken: ACCESS_TOKEN });

    // Act
    const token = await fetchPublisherToken(ENVIRONMENT);

    // Assert
    expect(token).toBe(ACCESS_TOKEN);
    expect(requestAccessToken).toHaveBeenCalledWith({
      tokenUrl: "https://login.microsoftonline.com/tenant-id/oauth2/v2.0/token",
      clientId: "client-id",
      clientSecret: CLIENT_SECRET,
      scope: "client-id/.default"
    });
  });

  it.each(["AZURE_TENANT_ID", "CATH_SERVICE_API_CLIENT_ID", "CATH_SERVICE_API_CLIENT_SECRET"])(
    "should fail before calling Entra when %s is not set",
    async (name) => {
      // Arrange
      const environment = { ...ENVIRONMENT, [name]: "" };

      // Act
      const fetching = fetchPublisherToken(environment);

      // Assert
      await expect(fetching).rejects.toThrow(`${name} is not set`);
      expect(requestAccessToken).not.toHaveBeenCalled();
    }
  );

  it("should fail with the reason when Entra does not return a token", async () => {
    // Arrange
    vi.mocked(requestAccessToken).mockResolvedValue({ kind: "http-status", status: 401 });

    // Act
    const fetching = fetchPublisherToken(ENVIRONMENT);

    // Assert
    await expect(fetching).rejects.toThrow('Entra token request failed: {"kind":"http-status","status":401}');
  });
});
