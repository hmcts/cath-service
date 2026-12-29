import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockSendEmail = vi.fn();
const mockValidateEmailRateLimit = vi.fn();

class MockNotifyClient {
  sendEmail = mockSendEmail;
}

vi.mock("notifications-node-client", () => ({
  NotifyClient: MockNotifyClient
}));

vi.mock("@hmcts/email-rate-limit", () => ({
  validateEmailRateLimit: mockValidateEmailRateLimit
}));

const { createUnidentifiedBlobEmailSender } = await import("./unidentified-blob-email.js");
const { GOVUK_NOTIFY_TEMPLATE_ID_UNIDENTIFIED_BLOB } = await import("@hmcts/govuk-notify");

const RECIPIENT = "pi-team@example.com";
const ARRAY_OF_IDS = ["123 - MANUAL_UPLOAD (artefact-1)", "456 - SNL (artefact-2)"];
const ENV_KEYS = ["GOVUK_NOTIFY_API_KEY", "PI_TEAM_EMAIL", "ENV_NAME"];

describe("createUnidentifiedBlobEmailSender", () => {
  const originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOVUK_NOTIFY_API_KEY = randomBytes(16).toString("hex");
    process.env.PI_TEAM_EMAIL = RECIPIENT;
    process.env.ENV_NAME = "aat";
    mockValidateEmailRateLimit.mockResolvedValue(undefined);
    mockSendEmail.mockResolvedValue({ data: { id: "notification-id" } });
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  it("should send the ids to the PI team using the unidentified blob template", async () => {
    // Arrange
    const send = createUnidentifiedBlobEmailSender();

    // Act
    await send(ARRAY_OF_IDS);

    // Assert
    expect(mockSendEmail).toHaveBeenCalledWith(GOVUK_NOTIFY_TEMPLATE_ID_UNIDENTIFIED_BLOB, RECIPIENT, {
      personalisation: { array_of_ids: ARRAY_OF_IDS, env_name: "AAT" }
    });
  });

  it("should apply the standard rate limit to the PI team address", async () => {
    // Arrange
    const send = createUnidentifiedBlobEmailSender();

    // Act
    await send(ARRAY_OF_IDS);

    // Assert
    expect(mockValidateEmailRateLimit).toHaveBeenCalledWith(RECIPIENT, "STANDARD", "Email");
  });

  it("should use Local as the env name when ENV_NAME is not set", async () => {
    // Arrange
    delete process.env.ENV_NAME;
    const send = createUnidentifiedBlobEmailSender();

    // Act
    await send(ARRAY_OF_IDS);

    // Assert
    expect(mockSendEmail.mock.calls[0][2].personalisation.env_name).toBe("Local");
  });

  it.each(["GOVUK_NOTIFY_API_KEY", "PI_TEAM_EMAIL"])("should throw on creation when %s is not set", (key) => {
    // Arrange
    delete process.env[key];

    // Act & Assert
    expect(() => createUnidentifiedBlobEmailSender()).toThrow(`${key} environment variable is not set`);
  });

  it("should throw on creation when the recipient is not a valid email address", () => {
    // Arrange
    process.env.PI_TEAM_EMAIL = "not-an-email";

    // Act & Assert
    expect(() => createUnidentifiedBlobEmailSender()).toThrow("PI_TEAM_EMAIL is not a valid email address");
  });

  it("should wrap Notify API errors with the GOV.UK Notify prefix", async () => {
    // Arrange
    mockSendEmail.mockRejectedValue({
      response: { status: 400, data: { errors: [{ error: "BadRequestError", message: "Missing personalisation: array_of_ids" }] } }
    });
    const send = createUnidentifiedBlobEmailSender();

    // Act & Assert
    await expect(send(ARRAY_OF_IDS)).rejects.toThrow("GOV.UK Notify error: Missing personalisation: array_of_ids");
  });

  it("should wrap rate limit errors with the GOV.UK Notify prefix", async () => {
    // Arrange
    mockValidateEmailRateLimit.mockRejectedValue(new Error("Rate limit has been exceeded."));
    const send = createUnidentifiedBlobEmailSender();

    // Act & Assert
    await expect(send(ARRAY_OF_IDS)).rejects.toThrow("GOV.UK Notify error: Rate limit has been exceeded.");
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
