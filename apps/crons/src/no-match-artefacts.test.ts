import { reportNoMatchArtefacts } from "@hmcts/publication";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeConnections } from "./close-connections.js";
import noMatchArtefacts from "./no-match-artefacts.js";

vi.mock("@hmcts/publication", () => ({
  reportNoMatchArtefacts: vi.fn()
}));

vi.mock("./close-connections.js", () => ({
  closeConnections: vi.fn()
}));

describe("no-match-artefacts cron", () => {
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(closeConnections).mockResolvedValue(undefined);
    consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should log the found count and that the email was sent, then close connections", async () => {
    // Arrange
    vi.mocked(reportNoMatchArtefacts).mockResolvedValue({ found: 3, emailSent: true });

    // Act
    await noMatchArtefacts();

    // Assert
    expect(consoleInfoSpy).toHaveBeenCalledWith("[NoMatchArtefacts] Found 3 NoMatch artefact(s); unidentified blob email sent");
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[NoMatchArtefacts]");
  });

  it("should log that no NoMatch artefacts were found when the count is zero", async () => {
    // Arrange
    vi.mocked(reportNoMatchArtefacts).mockResolvedValue({ found: 0, emailSent: false });

    // Act
    await noMatchArtefacts();

    // Assert
    expect(consoleInfoSpy).toHaveBeenCalledWith("[NoMatchArtefacts] No NoMatch artefacts found");
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[NoMatchArtefacts]");
  });

  it("should log that the email was not sent when the send failed", async () => {
    // Arrange
    vi.mocked(reportNoMatchArtefacts).mockResolvedValue({ found: 2, emailSent: false });

    // Act
    await noMatchArtefacts();

    // Assert
    expect(consoleInfoSpy).toHaveBeenCalledWith("[NoMatchArtefacts] Found 2 NoMatch artefact(s); unidentified blob email not sent");
  });

  it("should log the error message, rethrow and still close connections when the report fails", async () => {
    // Arrange
    const error = new Error("Connection refused");
    vi.mocked(reportNoMatchArtefacts).mockRejectedValue(error);

    // Act & Assert
    await expect(noMatchArtefacts()).rejects.toBe(error);
    expect(consoleErrorSpy).toHaveBeenCalledWith("[NoMatchArtefacts] Failed: Connection refused");
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[NoMatchArtefacts]");
  });

  it("should log a non-Error rejection as a string", async () => {
    // Arrange
    vi.mocked(reportNoMatchArtefacts).mockRejectedValue("timeout");

    // Act & Assert
    await expect(noMatchArtefacts()).rejects.toBe("timeout");
    expect(consoleErrorSpy).toHaveBeenCalledWith("[NoMatchArtefacts] Failed: timeout");
  });
});
