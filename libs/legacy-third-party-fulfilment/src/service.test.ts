import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendThirdPartyDeletion, sendThirdPartyPublications } from "./service.js";

const mockPushLogCreate = vi.hoisted(() => vi.fn());

vi.mock("@hmcts/feature-flags", () => ({
  canSendOnChannel: vi.fn(),
  OUTBOUND_CHANNEL: { COURTEL: "cath-send-courtel" }
}));

vi.mock("@hmcts/location", () => ({
  getLocationWithDetails: vi.fn().mockResolvedValue({ name: "Test Court", regions: [], subJurisdictions: [] })
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    thirdPartyPushLog: {
      create: mockPushLogCreate
    }
  }
}));

vi.mock("./push/headers.js", () => ({
  buildPushHeaders: vi.fn().mockResolvedValue({ "x-provenance": "test" })
}));

vi.mock("./push/retry.js", () => ({
  pushWithRetry: vi.fn().mockResolvedValue({ statusCode: 200, success: true })
}));

vi.mock("./queries.js", () => ({
  findSubscribersByListType: vi.fn()
}));

const { canSendOnChannel } = await import("@hmcts/feature-flags");
const { buildPushHeaders } = await import("./push/headers.js");
const { pushWithRetry } = await import("./push/retry.js");
const { findSubscribersByListType } = await import("./queries.js");

const BASE_PARAMS = {
  artefactId: "artefact-1",
  locationId: "1",
  listTypeId: 10,
  contentDate: new Date("2024-01-01"),
  sensitivity: "PUBLIC",
  language: "ENGLISH",
  displayFrom: new Date("2024-01-01"),
  displayTo: new Date("2024-12-31"),
  provenance: "MANUAL_UPLOAD",
  isUpdate: false
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(canSendOnChannel).mockResolvedValue(true);
  vi.mocked(pushWithRetry).mockResolvedValue({ statusCode: 200, success: true });
  vi.mocked(findSubscribersByListType).mockResolvedValue([{ id: "sub-1", user: { id: "user-1", name: "courtel" } }] as never);
  mockPushLogCreate.mockResolvedValue({});
  process.env.COURTEL_API_URL = "https://courtel.example.com/api";
  process.env.COURTEL_CERTIFICATE = Buffer.from("-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----").toString("base64");
});

describe("sendThirdPartyPublications", () => {
  it("returns early if COURTEL_API_URL is not set", async () => {
    delete process.env.COURTEL_API_URL;
    await sendThirdPartyPublications(BASE_PARAMS);
    expect(pushWithRetry).not.toHaveBeenCalled();
  });

  it("returns early if COURTEL_CERTIFICATE is not set", async () => {
    delete process.env.COURTEL_CERTIFICATE;
    await sendThirdPartyPublications(BASE_PARAMS);
    expect(pushWithRetry).not.toHaveBeenCalled();
  });

  it("returns early if no subscribers for the list type", async () => {
    vi.mocked(findSubscribersByListType).mockResolvedValue([]);
    await sendThirdPartyPublications(BASE_PARAMS);
    expect(pushWithRetry).not.toHaveBeenCalled();
  });

  it("pushes once to Courtel when subscribers exist", async () => {
    await sendThirdPartyPublications({ ...BASE_PARAMS, jsonData: { key: "value" } });
    expect(pushWithRetry).toHaveBeenCalledTimes(1);
    const [url, , , body] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(url).toBe("https://courtel.example.com/api");
    expect(body).toBe(JSON.stringify({ key: "value" }));
  });

  it("sends null body when jsonData is not provided", async () => {
    await sendThirdPartyPublications(BASE_PARAMS);
    const [, , , body] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(body).toBeNull();
  });

  it("decodes the certificate from base64", async () => {
    await sendThirdPartyPublications(BASE_PARAMS);
    const [, certPem] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(certPem).toContain("BEGIN CERTIFICATE");
  });

  it("logs push type as CREATE when isUpdate is false", async () => {
    await sendThirdPartyPublications({ ...BASE_PARAMS, isUpdate: false });
    expect(mockPushLogCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: "CREATE" }) }));
  });

  it("logs push type as UPDATE when isUpdate is true", async () => {
    await sendThirdPartyPublications({ ...BASE_PARAMS, isUpdate: true });
    expect(mockPushLogCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: "UPDATE" }) }));
  });

  it("forwards pdfPath to pushWithRetry when provided", async () => {
    const pdfPath = "/tmp/publication.pdf";
    await sendThirdPartyPublications({ ...BASE_PARAMS, pdfPath });
    const [, , , , , forwardedPdfPath] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(forwardedPdfPath).toBe(pdfPath);
  });

  it("forwards undefined pdfPath to pushWithRetry when not provided", async () => {
    await sendThirdPartyPublications(BASE_PARAMS);
    const [, , , , , forwardedPdfPath] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(forwardedPdfPath).toBeUndefined();
  });

  it("forwards flatFilePath to pushWithRetry when provided", async () => {
    const flatFilePath = "/tmp/artefact-1.xlsx";
    await sendThirdPartyPublications({ ...BASE_PARAMS, flatFilePath });
    const [, , , , , , forwardedFlatFilePath] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(forwardedFlatFilePath).toBe(flatFilePath);
  });

  it("forwards undefined flatFilePath to pushWithRetry when not provided", async () => {
    await sendThirdPartyPublications(BASE_PARAMS);
    const [, , , , , , forwardedFlatFilePath] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(forwardedFlatFilePath).toBeUndefined();
  });

  it("logs warning when writePushLog fails", async () => {
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockPushLogCreate.mockRejectedValue(new Error("DB write failed"));

    await sendThirdPartyPublications(BASE_PARAMS);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining("Failed to write push log:"), "DB write failed");
    consoleWarnSpy.mockRestore();
  });
});

describe("sendThirdPartyDeletion", () => {
  it("returns early if COURTEL_API_URL is not set", async () => {
    delete process.env.COURTEL_API_URL;
    await sendThirdPartyDeletion(BASE_PARAMS);
    expect(pushWithRetry).not.toHaveBeenCalled();
  });

  it("returns early if no subscribers", async () => {
    vi.mocked(findSubscribersByListType).mockResolvedValue([]);
    await sendThirdPartyDeletion(BASE_PARAMS);
    expect(pushWithRetry).not.toHaveBeenCalled();
  });

  it("pushes with null body when subscribers exist", async () => {
    await sendThirdPartyDeletion(BASE_PARAMS);
    expect(pushWithRetry).toHaveBeenCalledTimes(1);
    const [, , , body] = vi.mocked(pushWithRetry).mock.calls[0];
    expect(body).toBeNull();
  });

  it("logs push type as DELETION", async () => {
    await sendThirdPartyDeletion(BASE_PARAMS);
    expect(mockPushLogCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: "DELETION" }) }));
  });

  it("logs warning when writePushLog fails", async () => {
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockPushLogCreate.mockRejectedValue(new Error("DB write failed"));

    await sendThirdPartyDeletion(BASE_PARAMS);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(consoleWarnSpy).toHaveBeenCalledWith(expect.stringContaining("Failed to write push log:"), "DB write failed");
    consoleWarnSpy.mockRestore();
  });
});

describe("Courtel outbound channel gate", () => {
  it("should ask the Courtel flag and push a publication when it is on", async () => {
    // Act
    await sendThirdPartyPublications(BASE_PARAMS);

    // Assert
    expect(canSendOnChannel).toHaveBeenCalledWith("cath-send-courtel", { operation: "publish", artefactId: "artefact-1", recipientCount: 1 });
    expect(pushWithRetry).toHaveBeenCalledTimes(1);
  });

  it("should not push a publication or write a push log when the flag is off", async () => {
    // Arrange
    vi.mocked(canSendOnChannel).mockResolvedValue(false);

    // Act
    await sendThirdPartyPublications(BASE_PARAMS);

    // Assert
    expect(buildPushHeaders).not.toHaveBeenCalled();
    expect(pushWithRetry).not.toHaveBeenCalled();
    expect(mockPushLogCreate).not.toHaveBeenCalled();
  });

  it("should not ask the flag for a publication when there are no subscribers", async () => {
    // Arrange
    vi.mocked(findSubscribersByListType).mockResolvedValue([]);

    // Act
    await sendThirdPartyPublications(BASE_PARAMS);

    // Assert
    expect(canSendOnChannel).not.toHaveBeenCalled();
  });

  it("should ask the Courtel flag and push a deletion when it is on", async () => {
    // Act
    await sendThirdPartyDeletion(BASE_PARAMS);

    // Assert
    expect(canSendOnChannel).toHaveBeenCalledWith("cath-send-courtel", { operation: "delete", artefactId: "artefact-1", recipientCount: 1 });
    expect(pushWithRetry).toHaveBeenCalledTimes(1);
  });

  it("should not push a deletion or write a push log when the flag is off", async () => {
    // Arrange
    vi.mocked(canSendOnChannel).mockResolvedValue(false);

    // Act
    await sendThirdPartyDeletion(BASE_PARAMS);

    // Assert
    expect(pushWithRetry).not.toHaveBeenCalled();
    expect(mockPushLogCreate).not.toHaveBeenCalled();
  });

  it("should not ask the flag for a deletion when there are no subscribers", async () => {
    // Arrange
    vi.mocked(findSubscribersByListType).mockResolvedValue([]);

    // Act
    await sendThirdPartyDeletion(BASE_PARAMS);

    // Assert
    expect(canSendOnChannel).not.toHaveBeenCalled();
  });
});
