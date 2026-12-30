import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getOauthConfig, hasOauthClientSecret } from "./oauth-config.js";

vi.mock("./key-vault-service.js", () => ({
  createKeyVaultSecretName: (name: string, userId: string, type: string) => `${name}-${userId}-${type}`,
  getSecret: vi.fn()
}));

import { getSecret } from "./key-vault-service.js";

const CLIENT_SECRET = generateSecret();
const USER_NAME = "test-corp";
const USER_ID = "user-1";

const SECRETS: Record<string, string> = {
  "destination-url": "https://destination.example.com",
  "token-url": "https://token.example.com",
  scope: "api://scope/.default",
  "client-id": "client-id-value",
  "client-secret": CLIENT_SECRET
};

function mockSecrets(overrides: Record<string, string | undefined> = {}) {
  const values = { ...SECRETS, ...overrides };
  vi.mocked(getSecret).mockImplementation(async (name: string) => values[name.replace(`${USER_NAME}-${USER_ID}-`, "")]);
}

describe("getOauthConfig", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return the config when all five secrets are present", async () => {
    mockSecrets();

    const result = await getOauthConfig(USER_NAME, USER_ID);

    expect(result).toEqual({
      destinationUrl: "https://destination.example.com",
      tokenUrl: "https://token.example.com",
      scope: "api://scope/.default",
      clientId: "client-id-value",
      clientSecret: CLIENT_SECRET
    });
    expect(getSecret).toHaveBeenCalledTimes(5);
  });

  it.each(Object.keys(SECRETS))("should return undefined when %s is missing", async (name) => {
    mockSecrets({ [name]: undefined });

    expect(await getOauthConfig(USER_NAME, USER_ID)).toBeUndefined();
  });

  it.each(Object.keys(SECRETS))("should return undefined when %s is blank", async (name) => {
    mockSecrets({ [name]: "   " });

    expect(await getOauthConfig(USER_NAME, USER_ID)).toBeUndefined();
  });

  it("should propagate a failure reading a secret", async () => {
    vi.mocked(getSecret).mockRejectedValue(new Error("db down"));

    await expect(getOauthConfig(USER_NAME, USER_ID)).rejects.toThrow("db down");
  });
});

describe("hasOauthClientSecret", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return true when a client secret is stored", async () => {
    // Arrange
    mockSecrets();

    // Act
    const result = await hasOauthClientSecret(USER_NAME, USER_ID);

    // Assert
    expect(result).toBe(true);
    expect(getSecret).toHaveBeenCalledTimes(1);
    expect(getSecret).toHaveBeenCalledWith(`${USER_NAME}-${USER_ID}-client-secret`);
  });

  it("should return false when no client secret is stored", async () => {
    // Arrange
    mockSecrets({ "client-secret": undefined });

    // Act
    const result = await hasOauthClientSecret(USER_NAME, USER_ID);

    // Assert
    expect(result).toBe(false);
  });

  it("should return false when the stored client secret is whitespace", async () => {
    // Arrange
    mockSecrets({ "client-secret": "   " });

    // Act
    const result = await hasOauthClientSecret(USER_NAME, USER_ID);

    // Assert
    expect(result).toBe(false);
  });
});

function generateSecret() {
  return randomBytes(16).toString("hex");
}
