import { PutObjectCommand } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadHtmlToS3 } from "./s3-upload-service.js";

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn().mockImplementation(() => ({
    send: vi.fn()
  })),
  PutObjectCommand: vi.fn()
}));

vi.mock("./s3-client.js", () => ({
  createS3Client: vi.fn(() => ({
    send: vi.fn()
  }))
}));

describe("uploadHtmlToS3", () => {
  let originalEnv: NodeJS.ProcessEnv;
  let mockS3Send: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    originalEnv = process.env;
    process.env = {
      ...originalEnv,
      AWS_S3_XHIBIT_BUCKET_NAME: "test-bucket",
      AWS_S3_XHIBIT_PREFIX: "test-prefix/",
      AWS_S3_XHIBIT_REGION: "eu-west-2",
      AWS_ACCESS_KEY_ID: "test-key",
      AWS_SECRET_ACCESS_KEY: "test-secret"
    };

    mockS3Send = vi.fn().mockResolvedValue({});
    const { createS3Client } = await import("./s3-client.js");
    vi.mocked(createS3Client).mockReturnValue({
      send: mockS3Send
    } as any);
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.clearAllMocks();
  });

  it("should upload file to S3 successfully", async () => {
    const fileBuffer = Buffer.from("<html><body>Test</body></html>");
    const originalFilename = "test.html";
    const correlationId = "test-correlation-id";

    const result = await uploadHtmlToS3(fileBuffer, originalFilename, correlationId);

    expect(result.success).toBe(true);
    expect(result.bucketName).toBe("test-bucket");
    expect(result.s3Key).toBe("test-prefix/test.html");
    expect(mockS3Send).toHaveBeenCalledTimes(1);
  });

  it("should use original filename in S3 key", async () => {
    const fileBuffer = Buffer.from("<html></html>");
    const originalFilename = "test.htm";

    const result = await uploadHtmlToS3(fileBuffer, originalFilename);

    expect(result.s3Key).toBe("test-prefix/test.htm");
  });

  it("should use default prefix when AWS_S3_XHIBIT_PREFIX is not set", async () => {
    delete process.env.AWS_S3_XHIBIT_PREFIX;

    const fileBuffer = Buffer.from("<html></html>");
    const result = await uploadHtmlToS3(fileBuffer, "test.html");

    expect(result.s3Key).toMatch(/^pdda-html\//);
  });

  it("should throw error when bucket name is not configured", async () => {
    delete process.env.AWS_S3_XHIBIT_BUCKET_NAME;

    const fileBuffer = Buffer.from("<html></html>");

    await expect(uploadHtmlToS3(fileBuffer, "test.html")).rejects.toThrow("AWS S3 bucket name not configured");
  });

  it("should throw descriptive error when S3 upload fails", async () => {
    mockS3Send.mockRejectedValueOnce(new Error("Network error"));

    const fileBuffer = Buffer.from("<html></html>");

    await expect(uploadHtmlToS3(fileBuffer, "test.html")).rejects.toThrow("The file could not be uploaded to storage. Try again.");
  });

  it("should handle HTML file extension correctly", async () => {
    const fileBuffer = Buffer.from("<html></html>");
    const result = await uploadHtmlToS3(fileBuffer, "document.HTML");

    expect(result.s3Key).toMatch(/\.html$/i);
  });

  it("should handle HTM file extension correctly", async () => {
    const fileBuffer = Buffer.from("<html></html>");
    const result = await uploadHtmlToS3(fileBuffer, "document.HTM");

    expect(result.s3Key).toMatch(/\.htm$/i);
  });

  describe("characterisation", () => {
    it("should send a text/html PutObjectCommand with metadata and an empty correlation id by default", async () => {
      // Arrange
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));
      const fileBuffer = Buffer.from("<html></html>");

      // Act
      await uploadHtmlToS3(fileBuffer, "list.html");
      vi.useRealTimers();

      // Assert
      expect(PutObjectCommand).toHaveBeenCalledWith({
        Bucket: "test-bucket",
        Key: "test-prefix/list.html",
        Body: fileBuffer,
        ContentType: "text/html",
        Metadata: { originalFilename: "list.html", correlationId: "", uploadTimestamp: "2026-01-02T03:04:05.000Z" }
      });
    });

    it("should log every available AWS error detail when the upload fails", async () => {
      // Arrange
      const awsError = Object.assign(new Error("Access Denied"), {
        $response: { statusCode: 403, headers: { "x-amz-id-2": "abc" } },
        $metadata: { httpStatusCode: 403, attempts: 1 },
        Code: "AccessDenied",
        RequestId: "request-1"
      });
      mockS3Send.mockRejectedValueOnce(awsError);
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      // Act
      const upload = uploadHtmlToS3(Buffer.from("<html></html>"), "list.html", "correlation-1");

      // Assert
      await expect(upload).rejects.toThrow("The file could not be uploaded to storage. Try again.");
      expect(consoleSpy).toHaveBeenCalledWith("S3 upload failed:", {
        error: "Access Denied",
        bucketName: "test-bucket",
        s3Key: "test-prefix/list.html",
        correlationId: "correlation-1",
        statusCode: 403,
        headers: { "x-amz-id-2": "abc" },
        metadata: { httpStatusCode: 403, attempts: 1 },
        awsErrorCode: "AccessDenied",
        requestId: "request-1"
      });
      consoleSpy.mockRestore();
    });

    it("should log only the basic details when the failure is not an object", async () => {
      // Arrange
      mockS3Send.mockRejectedValueOnce("connection reset");
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      // Act
      const upload = uploadHtmlToS3(Buffer.from("<html></html>"), "list.html");

      // Assert
      await expect(upload).rejects.toThrow("The file could not be uploaded to storage. Try again.");
      expect(consoleSpy).toHaveBeenCalledWith("S3 upload failed:", {
        error: "Unknown error",
        bucketName: "test-bucket",
        s3Key: "test-prefix/list.html",
        correlationId: undefined
      });
      consoleSpy.mockRestore();
    });

    it("should not add AWS detail keys for an object error without them", async () => {
      // Arrange
      mockS3Send.mockRejectedValueOnce({ message: "plain object" });
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      // Act
      const upload = uploadHtmlToS3(Buffer.from("<html></html>"), "list.html", "correlation-2");

      // Assert
      await expect(upload).rejects.toThrow("The file could not be uploaded to storage. Try again.");
      expect(Object.keys(consoleSpy.mock.calls[0][1] as object)).toEqual(["error", "bucketName", "s3Key", "correlationId"]);
      consoleSpy.mockRestore();
    });
  });
});
