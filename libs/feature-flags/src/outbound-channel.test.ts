import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { evaluateFlag } from "./launch-darkly.js";
import { canSendOnChannel, OUTBOUND_CHANNEL } from "./outbound-channel.js";

vi.mock("./launch-darkly.js", () => ({
  evaluateFlag: vi.fn()
}));

const SERVICE_CONTEXT = { kind: "service", key: "cath-service" };
const LOG_CONTEXT = { artefactId: "artefact-1", recipientCount: 3, operation: "publish" };

describe("canSendOnChannel", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("should return true and log nothing when the flag is on", async () => {
    // Arrange
    vi.mocked(evaluateFlag).mockResolvedValue({ value: true, isFallback: false });

    // Act
    const result = await canSendOnChannel(OUTBOUND_CHANNEL.COURTEL, LOG_CONTEXT);

    // Assert
    expect(result).toBe(true);
    expect(evaluateFlag).toHaveBeenCalledWith("cath-send-courtel", SERVICE_CONTEXT, false);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("should return false and log a flag-off suppression when the flag is off", async () => {
    // Arrange
    vi.mocked(evaluateFlag).mockResolvedValue({ value: false, isFallback: false });

    // Act
    const result = await canSendOnChannel(OUTBOUND_CHANNEL.SUBSCRIPTION_EMAILS, LOG_CONTEXT);

    // Assert
    expect(result).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith("[OutboundSuppressed]", {
      ...LOG_CONTEXT,
      channel: "cath-send-subscription-emails",
      reason: "flag-off"
    });
  });

  it("should fall back to not sending and log flag-unavailable when OUTBOUND_FLAG_DEFAULT is unset", async () => {
    // Arrange
    vi.stubEnv("OUTBOUND_FLAG_DEFAULT", undefined);
    vi.mocked(evaluateFlag).mockImplementation(async (_key, _context, fallback) => ({ value: fallback, isFallback: true }));

    // Act
    const result = await canSendOnChannel(OUTBOUND_CHANNEL.THIRD_PARTY_PUBLICATIONS, LOG_CONTEXT);

    // Assert
    expect(result).toBe(false);
    expect(evaluateFlag).toHaveBeenCalledWith("cath-send-third-party-publications", SERVICE_CONTEXT, false);
    expect(warnSpy).toHaveBeenCalledWith("[OutboundSuppressed]", {
      ...LOG_CONTEXT,
      channel: "cath-send-third-party-publications",
      reason: "flag-unavailable"
    });
  });

  it("should treat an invalid OUTBOUND_FLAG_DEFAULT as off", async () => {
    // Arrange
    vi.stubEnv("OUTBOUND_FLAG_DEFAULT", "yes");
    vi.mocked(evaluateFlag).mockImplementation(async (_key, _context, fallback) => ({ value: fallback, isFallback: true }));

    // Act
    const result = await canSendOnChannel(OUTBOUND_CHANNEL.COURTEL, LOG_CONTEXT);

    // Assert
    expect(result).toBe(false);
  });

  it("should fall back to sending when LaunchDarkly is unavailable and OUTBOUND_FLAG_DEFAULT is on", async () => {
    // Arrange
    vi.stubEnv("OUTBOUND_FLAG_DEFAULT", "on");
    vi.mocked(evaluateFlag).mockImplementation(async (_key, _context, fallback) => ({ value: fallback, isFallback: true }));

    // Act
    const result = await canSendOnChannel(OUTBOUND_CHANNEL.COURTEL, LOG_CONTEXT);

    // Assert
    expect(result).toBe(true);
    expect(evaluateFlag).toHaveBeenCalledWith("cath-send-courtel", SERVICE_CONTEXT, true);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("should always fall back to sending media application emails whatever OUTBOUND_FLAG_DEFAULT is", async () => {
    // Arrange
    vi.stubEnv("OUTBOUND_FLAG_DEFAULT", "off");
    vi.mocked(evaluateFlag).mockImplementation(async (_key, _context, fallback) => ({ value: fallback, isFallback: true }));

    // Act
    const result = await canSendOnChannel(OUTBOUND_CHANNEL.MEDIA_APPLICATION_EMAILS, { operation: "media-rejection" });

    // Assert
    expect(result).toBe(true);
    expect(evaluateFlag).toHaveBeenCalledWith("cath-send-media-application-emails", SERVICE_CONTEXT, true);
  });

  it("should follow OUTBOUND_FLAG_DEFAULT for inactive account emails when LaunchDarkly is unavailable", async () => {
    // Arrange
    vi.stubEnv("OUTBOUND_FLAG_DEFAULT", "off");
    vi.mocked(evaluateFlag).mockImplementation(async (_key, _context, fallback) => ({ value: fallback, isFallback: true }));

    // Act
    const result = await canSendOnChannel(OUTBOUND_CHANNEL.INACTIVE_ACCOUNT_EMAILS, { operation: "inactive-accounts" });

    // Assert
    expect(result).toBe(false);
    expect(evaluateFlag).toHaveBeenCalledWith("cath-send-inactive-account-emails", SERVICE_CONTEXT, false);
    expect(warnSpy).toHaveBeenCalledWith("[OutboundSuppressed]", {
      operation: "inactive-accounts",
      channel: "cath-send-inactive-account-emails",
      reason: "flag-unavailable"
    });
  });
});
