import { randomUUID } from "node:crypto";
import { archiveAndDeleteUser } from "@hmcts/account/user-archive";
import { deleteB2cUser, getGraphApiAccessToken } from "@hmcts/auth/graph-api";
import { validateEmailRateLimit } from "@hmcts/email-rate-limit";
import { canSendOnChannel } from "@hmcts/feature-flags";
import { tryConsumeToken } from "@hmcts/redis";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getNotificationSettings, sendIdamSignInNotificationEmail, sendMediaAccountDeletionEmail, sendMediaVerificationEmail } from "./notifications.js";
import {
  findAdminUsersForDeletion,
  findIdamUsersForDeletion,
  findIdamUsersForSignInNotification,
  findMediaUsersForDeletion,
  findMediaUsersForVerification
} from "./queries.js";
import { processInactiveAccounts } from "./service.js";
import { getInactivitySettings } from "./settings.js";

vi.mock("@hmcts/account/user-archive", () => ({ archiveAndDeleteUser: vi.fn() }));
vi.mock("@hmcts/auth/graph-api", () => ({ deleteB2cUser: vi.fn(), getGraphApiAccessToken: vi.fn() }));
vi.mock("@hmcts/redis", () => ({ tryConsumeToken: vi.fn() }));
vi.mock("@hmcts/feature-flags", () => ({
  canSendOnChannel: vi.fn(),
  OUTBOUND_CHANNEL: { INACTIVE_ACCOUNT_EMAILS: "cath-send-inactive-account-emails" }
}));
vi.mock("./settings.js", () => ({ getInactivitySettings: vi.fn() }));
vi.mock("./notifications.js", () => ({
  getNotificationSettings: vi.fn(),
  sendMediaVerificationEmail: vi.fn(),
  sendIdamSignInNotificationEmail: vi.fn(),
  sendMediaAccountDeletionEmail: vi.fn()
}));
vi.mock("./queries.js", () => ({
  findMediaUsersForVerification: vi.fn(),
  findIdamUsersForSignInNotification: vi.fn(),
  findMediaUsersForDeletion: vi.fn(),
  findAdminUsersForDeletion: vi.fn(),
  findIdamUsersForDeletion: vi.fn()
}));

const SETTINGS = { startDate: new Date("2026-01-01T00:00:00.000Z"), mediaVerificationEmailDays: 350 } as ReturnType<typeof getInactivitySettings>;
const NOTIFICATION_SETTINGS = { apiKey: randomUUID() } as ReturnType<typeof getNotificationSettings>;
const EMPTY = { succeeded: 0, skipped: 0, failed: 0 };
const FINDERS = [
  findMediaUsersForVerification,
  findIdamUsersForSignInNotification,
  findMediaUsersForDeletion,
  findAdminUsersForDeletion,
  findIdamUsersForDeletion
] as const;

function mediaDeletionUser(userId: string, lastVerifiedDate = new Date("2026-01-10T09:00:00.000Z")) {
  return { userId, email: `${userId}@example.com`, firstName: "Media", lastVerifiedDate };
}

function notifyError(status: number, error: string, message: string) {
  return Object.assign(new Error("Request failed"), { response: { status, data: { errors: [{ error, message }] } } });
}

function mockBatches(finder: (typeof FINDERS)[number], ...batches: { userId: string }[][]) {
  for (const batch of batches) {
    vi.mocked(finder).mockResolvedValueOnce(batch as never);
  }
}

describe("processInactiveAccounts", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getInactivitySettings).mockReturnValue(SETTINGS);
    vi.mocked(getNotificationSettings).mockReturnValue(NOTIFICATION_SETTINGS);
    for (const finder of FINDERS) {
      vi.mocked(finder).mockReset().mockResolvedValue([]);
    }
    vi.mocked(sendMediaVerificationEmail).mockResolvedValue(undefined);
    vi.mocked(sendIdamSignInNotificationEmail).mockResolvedValue(undefined);
    vi.mocked(sendMediaAccountDeletionEmail).mockResolvedValue(undefined);
    vi.mocked(archiveAndDeleteUser).mockResolvedValue(true);
    vi.mocked(getGraphApiAccessToken).mockResolvedValue("graph-token");
    vi.mocked(deleteB2cUser).mockResolvedValue(undefined);
    vi.mocked(canSendOnChannel).mockResolvedValue(true);
  });

  it("should load and validate settings before doing any work", async () => {
    // Arrange
    vi.mocked(getInactivitySettings).mockImplementation(() => {
      throw new Error("INACTIVE_ACCOUNTS_START_DATE must be a date in the format YYYY-MM-DD");
    });

    // Act & Assert
    await expect(processInactiveAccounts()).rejects.toThrow("INACTIVE_ACCOUNTS_START_DATE must be a date");
    for (const finder of FINDERS) {
      expect(finder).not.toHaveBeenCalled();
    }
  });

  it("should fail before any query when the Notify settings are missing", async () => {
    // Arrange
    vi.mocked(getNotificationSettings).mockImplementation(() => {
      throw new Error("GOVUK_NOTIFY_API_KEY is required");
    });

    // Act & Assert
    await expect(processInactiveAccounts()).rejects.toThrow("GOVUK_NOTIFY_API_KEY is required");
    expect(findMediaUsersForVerification).not.toHaveBeenCalled();
  });

  it("should run the five steps in PIP's order with the same settings and run date", async () => {
    // Act
    const summary = await processInactiveAccounts();

    // Assert
    const firstCallOrder = FINDERS.map((finder) => vi.mocked(finder).mock.invocationCallOrder[0]);
    expect(firstCallOrder).toEqual([...firstCallOrder].sort((a, b) => a - b));
    const runDate = vi.mocked(findMediaUsersForVerification).mock.calls[0][1];
    for (const finder of FINDERS) {
      expect(finder).toHaveBeenCalledWith(SETTINGS, runDate, undefined);
    }
    expect(summary).toEqual({
      mediaVerificationEmails: EMPTY,
      idamSignInEmails: EMPTY,
      mediaDeletions: EMPTY,
      adminDeletions: EMPTY,
      idamDeletions: EMPTY
    });
  });

  it("should send one email per notify candidate and archive and delete every deletion candidate", async () => {
    // Arrange
    const mediaUser = { userId: "m-1", email: "m@example.com", firstName: "M" };
    const idamUser = { userId: "i-1", email: "i@example.com", firstName: "I", surname: "S", userProvenance: "CFT_IDAM", lastSignedInDate: new Date() };
    mockBatches(findMediaUsersForVerification, [mediaUser]);
    mockBatches(findIdamUsersForSignInNotification, [idamUser]);
    mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("md-1")]);
    mockBatches(findAdminUsersForDeletion, [{ userId: "a-1" }, { userId: "a-2" }]);
    mockBatches(findIdamUsersForDeletion, [{ userId: "id-1" }]);

    // Act
    const summary = await processInactiveAccounts();

    // Assert
    expect(sendMediaVerificationEmail).toHaveBeenCalledTimes(1);
    expect(sendMediaVerificationEmail).toHaveBeenCalledWith(NOTIFICATION_SETTINGS, mediaUser);
    expect(sendIdamSignInNotificationEmail).toHaveBeenCalledTimes(1);
    expect(sendIdamSignInNotificationEmail).toHaveBeenCalledWith(NOTIFICATION_SETTINGS, idamUser);
    expect(vi.mocked(archiveAndDeleteUser).mock.calls.map(([userId]) => userId)).toEqual(["md-1", "a-1", "a-2", "id-1"]);
    expect(summary).toEqual({
      mediaVerificationEmails: { succeeded: 1, skipped: 0, failed: 0 },
      idamSignInEmails: { succeeded: 1, skipped: 0, failed: 0 },
      mediaDeletions: { succeeded: 1, skipped: 0, failed: 0 },
      adminDeletions: { succeeded: 2, skipped: 0, failed: 0 },
      idamDeletions: { succeeded: 1, skipped: 0, failed: 0 }
    });
  });

  it("should get the Graph token once per run and pass it to every B2C delete", async () => {
    // Arrange
    mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("md-1"), mediaDeletionUser("md-2")]);
    vi.mocked(archiveAndDeleteUser).mockImplementation(async (userId, deleter) => {
      await deleter(`b2c-${userId}`);
      return true;
    });

    // Act
    await processInactiveAccounts();

    // Assert
    expect(getGraphApiAccessToken).toHaveBeenCalledTimes(1);
    expect(deleteB2cUser).toHaveBeenCalledWith("graph-token", "b2c-md-1");
    expect(deleteB2cUser).toHaveBeenCalledWith("graph-token", "b2c-md-2");
  });

  it("should not get a Graph token when no deletion needs B2C", async () => {
    // Arrange
    mockBatches(findAdminUsersForDeletion, [{ userId: "a-1" }]);

    // Act
    await processInactiveAccounts();

    // Assert
    expect(archiveAndDeleteUser).toHaveBeenCalledTimes(1);
    expect(getGraphApiAccessToken).not.toHaveBeenCalled();
  });

  it("should count a failure for one user, log only the user ID and error details, and carry on", async () => {
    // Arrange
    mockBatches(findMediaUsersForVerification, [
      { userId: "m-1", email: "fails@example.com", firstName: "F" },
      { userId: "m-2", email: "ok@example.com", firstName: "O" }
    ] as never);
    vi.mocked(sendMediaVerificationEmail).mockRejectedValueOnce(
      Object.assign(new Error("Request failed"), { response: { status: 400, data: { errors: [{ error: "BadRequestError", message: "Bad email" }] } } })
    );
    mockBatches(findIdamUsersForDeletion, [{ userId: "id-1" }, { userId: "id-2" }]);
    vi.mocked(archiveAndDeleteUser).mockRejectedValueOnce(
      Object.assign(
        new Error("\nInvalid `tx.userArchive.create()` invocation:\n{ email: 'x@example.com' }\nUnique constraint failed on the fields: (`user_id`)"),
        {
          code: "P2002"
        }
      )
    );

    // Act
    const summary = await processInactiveAccounts();

    // Assert
    expect(sendMediaVerificationEmail).toHaveBeenCalledTimes(2);
    expect(archiveAndDeleteUser).toHaveBeenCalledTimes(2);
    expect(summary.mediaVerificationEmails).toEqual({ succeeded: 1, skipped: 0, failed: 1 });
    expect(summary.idamDeletions).toEqual({ succeeded: 1, skipped: 0, failed: 1 });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Inactive accounts: failed to process user", {
      step: "media-verification-email",
      userId: "m-1",
      status: 400,
      message: "Bad email"
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Inactive accounts: failed to process user", {
      step: "idam-deletion",
      userId: "id-1",
      code: "P2002",
      message: "Unique constraint failed on the fields: (`user_id`)"
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("@example.com");
  });

  it("should log a fixed code, not the masked recipient, when the real email rate limiter rejects", async () => {
    // Arrange
    vi.mocked(tryConsumeToken).mockResolvedValue(false);
    const rateLimitError = await validateEmailRateLimit("john.smith@example.com", "STANDARD", "Email").catch((error: unknown) => error);
    mockBatches(findMediaUsersForVerification, [{ userId: "m-1", email: "john.smith@example.com", firstName: "John" }] as never);
    vi.mocked(sendMediaVerificationEmail).mockRejectedValueOnce(rateLimitError);

    // Act
    const summary = await processInactiveAccounts();

    // Assert
    expect(summary.mediaVerificationEmails).toEqual({ succeeded: 0, skipped: 0, failed: 1 });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Inactive accounts: failed to process user", {
      step: "media-verification-email",
      userId: "m-1",
      code: "EMAIL_RATE_LIMITED",
      message: "Email rate limit exceeded"
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("@");
  });

  it.each([
    { thrown: new Error("Plain failure"), expected: { message: "Plain failure" } },
    { thrown: "a string", expected: { message: "Unknown error" } },
    { thrown: null, expected: { message: "Unknown error" } },
    { thrown: Object.assign(new Error(""), { code: "P1001" }), expected: { code: "P1001", message: "Unknown error" } }
  ])("should describe the error $thrown safely", async ({ thrown, expected }) => {
    // Arrange
    mockBatches(findAdminUsersForDeletion, [{ userId: "a-1" }]);
    vi.mocked(archiveAndDeleteUser).mockRejectedValueOnce(thrown);

    // Act
    await processInactiveAccounts();

    // Assert
    expect(consoleErrorSpy).toHaveBeenCalledWith("Inactive accounts: failed to process user", { step: "admin-deletion", userId: "a-1", ...expected });
  });

  it("should count a false result from archiveAndDeleteUser as skipped", async () => {
    // Arrange
    mockBatches(findAdminUsersForDeletion, [{ userId: "a-1" }, { userId: "a-2" }]);
    vi.mocked(archiveAndDeleteUser).mockResolvedValueOnce(false);

    // Act
    const summary = await processInactiveAccounts();

    // Assert
    expect(summary.adminDeletions).toEqual({ succeeded: 1, skipped: 1, failed: 0 });
  });

  it("should keep reading batches after the last user ID until a batch comes back empty", async () => {
    // Arrange
    mockBatches(findIdamUsersForDeletion, [{ userId: "id-1" }, { userId: "id-2" }], [{ userId: "id-3" }], []);

    // Act
    const summary = await processInactiveAccounts();

    // Assert
    const afterIds = vi.mocked(findIdamUsersForDeletion).mock.calls.map((call) => call[2]);
    expect(afterIds).toEqual([undefined, "id-2", "id-3"]);
    expect(summary.idamDeletions.succeeded).toBe(3);
  });

  describe("media-deletion", () => {
    it("should send the deletion email before archiving and deleting each media user", async () => {
      // Arrange
      const users = [mediaDeletionUser("md-1"), mediaDeletionUser("md-2")];
      mockBatches(findMediaUsersForDeletion, users);

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      const emailOrder = vi.mocked(sendMediaAccountDeletionEmail).mock.invocationCallOrder;
      const deleteOrder = vi.mocked(archiveAndDeleteUser).mock.invocationCallOrder;
      expect(sendMediaAccountDeletionEmail).toHaveBeenNthCalledWith(1, NOTIFICATION_SETTINGS, users[0], new Date("2026-12-26T00:00:00.000Z"));
      expect(sendMediaAccountDeletionEmail).toHaveBeenNthCalledWith(2, NOTIFICATION_SETTINGS, users[1], new Date("2026-12-26T00:00:00.000Z"));
      expect(vi.mocked(archiveAndDeleteUser).mock.calls.map(([userId]) => userId)).toEqual(["md-1", "md-2"]);
      expect(emailOrder[0]).toBeLessThan(deleteOrder[0]);
      expect(deleteOrder[0]).toBeLessThan(emailOrder[1]);
      expect(emailOrder[1]).toBeLessThan(deleteOrder[1]);
      expect(summary.mediaDeletions).toEqual({ succeeded: 2, skipped: 0, failed: 0 });
    });

    it("should keep the account and count it failed when the deletion email fails, then carry on", async () => {
      // Arrange
      mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("md-1"), mediaDeletionUser("md-2")]);
      vi.mocked(sendMediaAccountDeletionEmail).mockRejectedValueOnce(notifyError(400, "BadRequestError", "Missing personalisation: full-name"));

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(sendMediaAccountDeletionEmail).toHaveBeenCalledTimes(2);
      expect(vi.mocked(archiveAndDeleteUser).mock.calls.map(([userId]) => userId)).toEqual(["md-2"]);
      expect(summary.mediaDeletions).toEqual({ succeeded: 1, skipped: 0, failed: 1 });
      expect(consoleErrorSpy).toHaveBeenCalledWith("Inactive accounts: failed to process user", {
        step: "media-deletion",
        userId: "md-1",
        status: 400,
        message: "Missing personalisation: full-name"
      });
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("@example.com");
    });

    it("should delete the account and log a warning when Notify rejects the email address as invalid", async () => {
      // Arrange
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("md-1"), mediaDeletionUser("md-2")]);
      vi.mocked(sendMediaAccountDeletionEmail).mockRejectedValueOnce(notifyError(400, "ValidationError", "email_address Not a valid email address"));

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(vi.mocked(archiveAndDeleteUser).mock.calls.map(([userId]) => userId)).toEqual(["md-1", "md-2"]);
      expect(summary.mediaDeletions).toEqual({ succeeded: 2, skipped: 0, failed: 0 });
      expect(consoleWarnSpy).toHaveBeenCalledWith("Inactive accounts: deleting without the deletion email because Notify rejected the address", {
        step: "media-deletion",
        userId: "md-1",
        status: 400,
        message: "email_address Not a valid email address"
      });
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      expect(JSON.stringify(consoleWarnSpy.mock.calls)).not.toContain("@example.com");
    });

    it("should keep the account when Notify rejects the send with a team-only API key", async () => {
      // Arrange
      mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("md-1")]);
      vi.mocked(sendMediaAccountDeletionEmail).mockRejectedValueOnce(
        notifyError(400, "BadRequestError", "Can't send to this recipient using a team-only API key")
      );

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(archiveAndDeleteUser).not.toHaveBeenCalled();
      expect(summary.mediaDeletions).toEqual({ succeeded: 0, skipped: 0, failed: 1 });
    });

    it("should keep the account when Notify fails with a server error", async () => {
      // Arrange
      mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("md-1")]);
      vi.mocked(sendMediaAccountDeletionEmail).mockRejectedValueOnce(notifyError(500, "Exception", "Internal server error"));

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(archiveAndDeleteUser).not.toHaveBeenCalled();
      expect(summary.mediaDeletions).toEqual({ succeeded: 0, skipped: 0, failed: 1 });
    });

    it("should keep the account and log no address when the real email rate limiter rejects the deletion email", async () => {
      // Arrange
      vi.mocked(tryConsumeToken).mockResolvedValue(false);
      const rateLimitError = await validateEmailRateLimit("john.smith@example.com", "STANDARD", "Email").catch((error: unknown) => error);
      mockBatches(findMediaUsersForDeletion, [{ ...mediaDeletionUser("md-1"), email: "john.smith@example.com" }] as never);
      vi.mocked(sendMediaAccountDeletionEmail).mockRejectedValueOnce(rateLimitError);

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(archiveAndDeleteUser).not.toHaveBeenCalled();
      expect(summary.mediaDeletions).toEqual({ succeeded: 0, skipped: 0, failed: 1 });
      expect(consoleErrorSpy).toHaveBeenCalledWith("Inactive accounts: failed to process user", {
        step: "media-deletion",
        userId: "md-1",
        code: "EMAIL_RATE_LIMITED",
        message: "Email rate limit exceeded"
      });
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("@");
    });

    it("should count the user skipped when the account is already gone after the email is sent", async () => {
      // Arrange
      mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("md-1"), mediaDeletionUser("md-2")]);
      vi.mocked(archiveAndDeleteUser).mockResolvedValueOnce(false);

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(sendMediaAccountDeletionEmail).toHaveBeenCalledTimes(2);
      expect(archiveAndDeleteUser).toHaveBeenCalledTimes(2);
      expect(summary.mediaDeletions).toEqual({ succeeded: 1, skipped: 1, failed: 0 });
    });

    it("should not send the deletion email for admin or IDAM deletions", async () => {
      // Arrange
      mockBatches(findAdminUsersForDeletion, [{ userId: "a-1" }]);
      mockBatches(findIdamUsersForDeletion, [{ userId: "id-1" }]);

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(sendMediaAccountDeletionEmail).not.toHaveBeenCalled();
      expect(summary.adminDeletions).toEqual({ succeeded: 1, skipped: 0, failed: 0 });
      expect(summary.idamDeletions).toEqual({ succeeded: 1, skipped: 0, failed: 0 });
    });

    it("should pass the re-verification date worked out from the start date and configured verification days", async () => {
      // Arrange
      vi.mocked(getInactivitySettings).mockReturnValue({
        ...SETTINGS,
        startDate: new Date("2026-02-01T00:00:00.000Z"),
        mediaVerificationEmailDays: 10
      });
      const user = mediaDeletionUser("md-1", new Date("2025-06-01T12:00:00.000Z"));
      mockBatches(findMediaUsersForDeletion, [user]);

      // Act
      await processInactiveAccounts();

      // Assert
      expect(sendMediaAccountDeletionEmail).toHaveBeenCalledWith(NOTIFICATION_SETTINGS, user, new Date("2026-02-11T00:00:00.000Z"));
    });
  });

  describe("inactive account emails kill switch", () => {
    it("should check the inactive account emails channel once per run when several steps have users", async () => {
      // Arrange
      mockBatches(findMediaUsersForVerification, [{ userId: "media-1" }, { userId: "media-2" }]);
      mockBatches(findIdamUsersForSignInNotification, [{ userId: "idam-1" }]);
      mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("media-3")]);

      // Act
      await processInactiveAccounts();

      // Assert
      expect(canSendOnChannel).toHaveBeenCalledTimes(1);
      expect(canSendOnChannel).toHaveBeenCalledWith("cath-send-inactive-account-emails", { operation: "inactive-accounts" });
    });

    it("should not check the channel when no step has a user to email", async () => {
      // Arrange
      mockBatches(findAdminUsersForDeletion, [{ userId: "admin-1" }]);

      // Act
      await processInactiveAccounts();

      // Assert
      expect(canSendOnChannel).not.toHaveBeenCalled();
      expect(archiveAndDeleteUser).toHaveBeenCalledWith("admin-1", expect.any(Function));
    });

    it("should skip every email and keep media accounts when the channel is suppressed", async () => {
      // Arrange
      vi.mocked(canSendOnChannel).mockResolvedValue(false);
      mockBatches(findMediaUsersForVerification, [{ userId: "media-1" }]);
      mockBatches(findIdamUsersForSignInNotification, [{ userId: "idam-1" }]);
      mockBatches(findMediaUsersForDeletion, [mediaDeletionUser("media-2")]);

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(sendMediaVerificationEmail).not.toHaveBeenCalled();
      expect(sendIdamSignInNotificationEmail).not.toHaveBeenCalled();
      expect(sendMediaAccountDeletionEmail).not.toHaveBeenCalled();
      expect(archiveAndDeleteUser).not.toHaveBeenCalled();
      expect(summary.mediaVerificationEmails).toEqual({ succeeded: 0, skipped: 1, failed: 0 });
      expect(summary.idamSignInEmails).toEqual({ succeeded: 0, skipped: 1, failed: 0 });
      expect(summary.mediaDeletions).toEqual({ succeeded: 0, skipped: 1, failed: 0 });
    });

    it("should still delete admin and IDAM accounts when the channel is suppressed, because they get no email", async () => {
      // Arrange
      vi.mocked(canSendOnChannel).mockResolvedValue(false);
      mockBatches(findAdminUsersForDeletion, [{ userId: "admin-1" }]);
      mockBatches(findIdamUsersForDeletion, [{ userId: "idam-2" }]);

      // Act
      const summary = await processInactiveAccounts();

      // Assert
      expect(archiveAndDeleteUser).toHaveBeenCalledWith("admin-1", expect.any(Function));
      expect(archiveAndDeleteUser).toHaveBeenCalledWith("idam-2", expect.any(Function));
      expect(summary.adminDeletions).toEqual({ succeeded: 1, skipped: 0, failed: 0 });
      expect(summary.idamDeletions).toEqual({ succeeded: 1, skipped: 0, failed: 0 });
    });
  });
});
