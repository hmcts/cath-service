import { createUnidentifiedBlobEmailSender } from "@hmcts/notification";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findNoMatchArtefacts } from "./queries.js";
import { reportNoMatchArtefacts } from "./service.js";

vi.mock("@hmcts/notification", () => ({
  createUnidentifiedBlobEmailSender: vi.fn()
}));

vi.mock("./queries.js", () => ({
  findNoMatchArtefacts: vi.fn()
}));

const ARTEFACTS = [
  { artefactId: "artefact-1", provenance: "MANUAL_UPLOAD", locationId: "NoMatch123" },
  { artefactId: "artefact-2", provenance: "SNL", locationId: "NoMatchABC-9" }
];

describe("reportNoMatchArtefacts", () => {
  const sendEmail = vi.fn();
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createUnidentifiedBlobEmailSender).mockReturnValue(sendEmail);
    sendEmail.mockResolvedValue(undefined);
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should not send an email when there are no NoMatch artefacts", async () => {
    // Arrange
    vi.mocked(findNoMatchArtefacts).mockResolvedValue([]);

    // Act
    const result = await reportNoMatchArtefacts();

    // Assert
    expect(result).toEqual({ found: 0, emailSent: false });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("should send one email listing each artefact with the NoMatch prefix stripped", async () => {
    // Arrange
    vi.mocked(findNoMatchArtefacts).mockResolvedValue(ARTEFACTS);

    // Act
    const result = await reportNoMatchArtefacts();

    // Assert
    expect(result).toEqual({ found: 2, emailSent: true });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(["123 - MANUAL_UPLOAD (artefact-1)", "ABC-9 - SNL (artefact-2)"]);
  });

  it("should throw without querying when the email config is missing", async () => {
    // Arrange
    vi.mocked(createUnidentifiedBlobEmailSender).mockImplementation(() => {
      throw new Error("PI_TEAM_EMAIL environment variable is not set");
    });

    // Act & Assert
    await expect(reportNoMatchArtefacts()).rejects.toThrow("PI_TEAM_EMAIL environment variable is not set");
    expect(findNoMatchArtefacts).not.toHaveBeenCalled();
  });

  it("should propagate a database error", async () => {
    // Arrange
    vi.mocked(findNoMatchArtefacts).mockRejectedValue(new Error("Connection refused"));

    // Act & Assert
    await expect(reportNoMatchArtefacts()).rejects.toThrow("Connection refused");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("should log and swallow an email failure", async () => {
    // Arrange
    vi.mocked(findNoMatchArtefacts).mockResolvedValue(ARTEFACTS);
    sendEmail.mockRejectedValue(new Error("GOV.UK Notify error: Rate limit has been exceeded."));

    // Act
    const result = await reportNoMatchArtefacts();

    // Assert
    expect(result).toEqual({ found: 2, emailSent: false });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "[NoMatchArtefacts] Unidentified blob email failed to send: GOV.UK Notify error: Rate limit has been exceeded."
    );
  });

  it("should log a non-Error email failure as a string", async () => {
    // Arrange
    vi.mocked(findNoMatchArtefacts).mockResolvedValue(ARTEFACTS);
    sendEmail.mockRejectedValue("socket hang up");

    // Act
    const result = await reportNoMatchArtefacts();

    // Assert
    expect(result).toEqual({ found: 2, emailSent: false });
    expect(consoleErrorSpy).toHaveBeenCalledWith("[NoMatchArtefacts] Unidentified blob email failed to send: socket hang up");
  });
});
