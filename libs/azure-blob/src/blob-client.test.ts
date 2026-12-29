import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUploadData = vi.fn();
const mockDownload = vi.fn();
const mockDelete = vi.fn();
const mockCreateIfNotExists = vi.fn();
const mockGetProperties = vi.fn();
const mockGetBlockBlobClient = vi.fn((blobName: string) => ({
  uploadData: mockUploadData,
  url: `https://devstoreaccount1.blob.core.windows.net/artefact/${blobName}`
}));
const mockGetBlobClient = vi.fn(() => ({ download: mockDownload, delete: mockDelete, getProperties: mockGetProperties }));
const mockGetContainerClient = vi.fn(() => ({
  createIfNotExists: mockCreateIfNotExists,
  getBlockBlobClient: mockGetBlockBlobClient,
  getBlobClient: mockGetBlobClient
}));
const mockFromConnectionString = vi.fn(() => ({ getContainerClient: mockGetContainerClient }));
const MockStorageSharedKeyCredential = vi.fn();
const MockManagedIdentityCredential = vi.fn();

vi.mock("@azure/storage-blob", () => {
  function MockBlobServiceClient() {
    return { getContainerClient: mockGetContainerClient };
  }
  MockBlobServiceClient.fromConnectionString = mockFromConnectionString;
  return { BlobServiceClient: MockBlobServiceClient, StorageSharedKeyCredential: MockStorageSharedKeyCredential };
});

vi.mock("@azure/identity", () => ({
  ManagedIdentityCredential: MockManagedIdentityCredential
}));

describe("blob-client", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  describe("credential selection", () => {
    beforeEach(() => {
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_KEY", "");
      vi.stubEnv("MANAGED_IDENTITY_CLIENT_ID", "");
    });

    it("should use the connection string when a connection string, account key and account name are all set", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "cathsaaat");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_KEY", "base64key==");
      const { getBlobUrl } = await import("./blob-client.js");

      // Act
      getBlobUrl("abc123");

      // Assert
      expect(mockFromConnectionString).toHaveBeenCalledWith("conn-string");
      expect(MockStorageSharedKeyCredential).not.toHaveBeenCalled();
      expect(MockManagedIdentityCredential).not.toHaveBeenCalled();
      expect(console.info).toHaveBeenCalledWith("[AzureBlob] Blob Storage auth mode: connection-string");
    });

    it("should use the shared key instead of managed identity when an account key is set", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "cathsaaat");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_KEY", "base64key==");
      const { getBlobUrl } = await import("./blob-client.js");

      // Act
      getBlobUrl("abc123");

      // Assert
      expect(mockFromConnectionString).not.toHaveBeenCalled();
      expect(MockStorageSharedKeyCredential).toHaveBeenCalledWith("cathsaaat", "base64key==");
      expect(MockManagedIdentityCredential).not.toHaveBeenCalled();
      expect(console.info).toHaveBeenCalledWith("[AzureBlob] Blob Storage auth mode: shared-key");
    });

    it("should use ManagedIdentityCredential with an undefined client ID when only the account name is set and MANAGED_IDENTITY_CLIENT_ID is empty", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "cathsaaat");
      const { getBlobUrl } = await import("./blob-client.js");

      // Act
      getBlobUrl("abc123");

      // Assert
      expect(mockFromConnectionString).not.toHaveBeenCalled();
      expect(MockStorageSharedKeyCredential).not.toHaveBeenCalled();
      expect(MockManagedIdentityCredential).toHaveBeenCalledWith({ clientId: undefined });
      expect(console.info).toHaveBeenCalledWith("[AzureBlob] Blob Storage auth mode: managed-identity");
    });

    it("should pass MANAGED_IDENTITY_CLIENT_ID to ManagedIdentityCredential when it is set", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "cathsaaat");
      vi.stubEnv("MANAGED_IDENTITY_CLIENT_ID", "client-id-123");
      const { getBlobUrl } = await import("./blob-client.js");

      // Act
      getBlobUrl("abc123");

      // Assert
      expect(MockManagedIdentityCredential).toHaveBeenCalledWith({ clientId: "client-id-123" });
    });

    it("should build ManagedIdentityCredential once and log the auth mode once across multiple calls", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "cathsaaat");
      const { getBlobUrl } = await import("./blob-client.js");

      // Act
      getBlobUrl("first");
      getBlobUrl("second");
      getBlobUrl("third");

      // Assert
      expect(MockManagedIdentityCredential).toHaveBeenCalledTimes(1);
      expect(console.info).toHaveBeenCalledTimes(1);
    });

    it("should throw when neither a connection string nor an account name is set", async () => {
      // Arrange
      const { getBlobUrl } = await import("./blob-client.js");

      // Act & Assert
      expect(() => getBlobUrl("abc123")).toThrow("AZURE_STORAGE_ACCOUNT_NAME is required when AZURE_STORAGE_CONNECTION_STRING is not set");
      expect(MockManagedIdentityCredential).not.toHaveBeenCalled();
    });
  });

  describe("uploadBlob", () => {
    it("should upload JSON blob using connection string", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", buildConnectionString());
      mockCreateIfNotExists.mockResolvedValue({});
      mockUploadData.mockResolvedValue({});
      const { uploadBlob } = await import("./blob-client.js");

      // Act
      await uploadBlob("abc123.json", Buffer.from('{"key":"value"}'), "application/json");

      // Assert
      expect(mockFromConnectionString).toHaveBeenCalledTimes(1);
      expect(mockCreateIfNotExists).toHaveBeenCalledTimes(1);
      expect(mockGetBlockBlobClient).toHaveBeenCalledWith("abc123.json");
      expect(mockUploadData).toHaveBeenCalledWith(Buffer.from('{"key":"value"}'), { blobHTTPHeaders: { blobContentType: "application/json" } });
    });

    it("should upload flat file blob using connection string", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", buildConnectionString());
      mockCreateIfNotExists.mockResolvedValue({});
      mockUploadData.mockResolvedValue({});
      const { uploadBlob } = await import("./blob-client.js");

      // Act
      await uploadBlob("abc123.pdf", Buffer.from("pdf-content"), "application/pdf");

      // Assert
      expect(mockGetBlockBlobClient).toHaveBeenCalledWith("abc123.pdf");
      expect(mockUploadData).toHaveBeenCalledWith(Buffer.from("pdf-content"), { blobHTTPHeaders: { blobContentType: "application/pdf" } });
    });

    it("should upload blob without content type", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockCreateIfNotExists.mockResolvedValue({});
      mockUploadData.mockResolvedValue({});
      const { uploadBlob } = await import("./blob-client.js");

      // Act
      await uploadBlob("abc123.bin", Buffer.from("data"));

      // Assert
      expect(mockUploadData).toHaveBeenCalledWith(Buffer.from("data"), { blobHTTPHeaders: undefined });
    });

    it("should use StorageSharedKeyCredential when account key is set", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "cathsapr123");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_KEY", "base64key==");
      mockCreateIfNotExists.mockResolvedValue({});
      mockUploadData.mockResolvedValue({});
      const { uploadBlob } = await import("./blob-client.js");
      const { ManagedIdentityCredential } = await import("@azure/identity");

      // Act
      await uploadBlob("abc123.json", Buffer.from("{}"));

      // Assert
      expect(mockFromConnectionString).not.toHaveBeenCalled();
      expect(ManagedIdentityCredential).not.toHaveBeenCalled();
      expect(MockStorageSharedKeyCredential).toHaveBeenCalledWith("cathsapr123", "base64key==");
    });

    it("should use ManagedIdentityCredential when connection string is not set", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "myaccount");
      vi.stubEnv("MANAGED_IDENTITY_CLIENT_ID", "client-id-123");
      mockCreateIfNotExists.mockResolvedValue({});
      mockUploadData.mockResolvedValue({});
      const { uploadBlob } = await import("./blob-client.js");
      const { ManagedIdentityCredential } = await import("@azure/identity");

      // Act
      await uploadBlob("abc123.json", Buffer.from("{}"));

      // Assert
      expect(mockFromConnectionString).not.toHaveBeenCalled();
      expect(ManagedIdentityCredential).toHaveBeenCalledWith({ clientId: "client-id-123" });
    });

    it("should throw when neither connection string nor account name is set", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "");
      vi.stubEnv("AZURE_STORAGE_ACCOUNT_NAME", "");
      const { uploadBlob } = await import("./blob-client.js");

      // Act & Assert
      await expect(uploadBlob("abc.json", Buffer.from("{}"))).rejects.toThrow(
        "AZURE_STORAGE_ACCOUNT_NAME is required when AZURE_STORAGE_CONNECTION_STRING is not set"
      );
    });
  });

  describe("getBlobUrl", () => {
    it("should return the block blob url for the default artefact container", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const { getBlobUrl } = await import("./blob-client.js");

      // Act
      const result = getBlobUrl("abc123");

      // Assert
      expect(result).toBe("https://devstoreaccount1.blob.core.windows.net/artefact/abc123");
      expect(mockGetContainerClient).toHaveBeenCalledWith("artefact");
      expect(mockGetBlockBlobClient).toHaveBeenCalledWith("abc123");
    });

    it("should use the supplied container name", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const { CONTAINER, getBlobUrl } = await import("./blob-client.js");

      // Act
      getBlobUrl("abc123.pdf", CONTAINER.PUBLICATIONS);

      // Assert
      expect(mockGetContainerClient).toHaveBeenCalledWith("publications");
    });
  });

  describe("downloadBlob", () => {
    it("should return Buffer when blob is found", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const mockStream = (async function* () {
        yield Buffer.from("hello ");
        yield Buffer.from("world");
      })();
      mockDownload.mockResolvedValue({ readableStreamBody: mockStream });
      const { downloadBlob } = await import("./blob-client.js");

      // Act
      const result = await downloadBlob("abc123.pdf");

      // Assert
      expect(result).toEqual(Buffer.from("hello world"));
      expect(mockGetBlobClient).toHaveBeenCalledWith("abc123.pdf");
    });

    it("should return null when blob is not found (404)", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const notFoundError = Object.assign(new Error("BlobNotFound"), { statusCode: 404 });
      mockDownload.mockRejectedValue(notFoundError);
      const { downloadBlob } = await import("./blob-client.js");

      // Act
      const result = await downloadBlob("missing.pdf");

      // Assert
      expect(result).toBeNull();
    });

    it("should propagate non-404 errors", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const serverError = Object.assign(new Error("Server error"), { statusCode: 500 });
      mockDownload.mockRejectedValue(serverError);
      const { downloadBlob } = await import("./blob-client.js");

      // Act & Assert
      await expect(downloadBlob("abc123.pdf")).rejects.toThrow("Server error");
    });
  });

  describe("getBlobProperties", () => {
    it("should return size when blob exists", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockGetProperties.mockResolvedValue({ contentLength: 12345 });
      const { getBlobProperties } = await import("./blob-client.js");

      // Act
      const result = await getBlobProperties("abc123.pdf");

      // Assert
      expect(result).toEqual({ size: 12345 });
      expect(mockGetBlobClient).toHaveBeenCalledWith("abc123.pdf");
    });

    it("should return null when blob is not found (404)", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const notFoundError = Object.assign(new Error("BlobNotFound"), { statusCode: 404 });
      mockGetProperties.mockRejectedValue(notFoundError);
      const { getBlobProperties } = await import("./blob-client.js");

      // Act
      const result = await getBlobProperties("missing.pdf");

      // Assert
      expect(result).toBeNull();
    });

    it("should propagate non-404 errors", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const serverError = Object.assign(new Error("Server error"), { statusCode: 500 });
      mockGetProperties.mockRejectedValue(serverError);
      const { getBlobProperties } = await import("./blob-client.js");

      // Act & Assert
      await expect(getBlobProperties("abc123.pdf")).rejects.toThrow("Server error");
    });
  });

  describe("deleteBlob", () => {
    it("should delete blob and return true when it exists", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockDelete.mockResolvedValue({});
      const { deleteBlob } = await import("./blob-client.js");

      // Act
      const result = await deleteBlob("abc123.pdf");

      // Assert
      expect(result).toBe(true);
      expect(mockGetBlobClient).toHaveBeenCalledWith("abc123.pdf");
      expect(mockDelete).toHaveBeenCalledTimes(1);
    });

    it("should return false when blob does not exist", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const notFoundError = Object.assign(new Error("BlobNotFound"), { statusCode: 404 });
      mockDelete.mockRejectedValue(notFoundError);
      const { deleteBlob } = await import("./blob-client.js");

      // Act & Assert
      await expect(deleteBlob("missing.pdf")).resolves.toBe(false);
    });

    it("should propagate non-404 errors", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      const serverError = Object.assign(new Error("Storage error"), { statusCode: 500 });
      mockDelete.mockRejectedValue(serverError);
      const { deleteBlob } = await import("./blob-client.js");

      // Act & Assert
      await expect(deleteBlob("abc123.pdf")).rejects.toThrow("Storage error");
    });
  });
  describe("uploadBlobWithMd5", () => {
    it("should upload with the MD5 and content type as blob headers", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockCreateIfNotExists.mockResolvedValue({});
      mockUploadData.mockResolvedValue({});
      const md5 = Buffer.from("0123456789abcdef");
      const { uploadBlobWithMd5 } = await import("./blob-client.js");

      // Act
      await uploadBlobWithMd5("abc123.pdf", Buffer.from("pdf"), { contentMd5: md5, contentType: "application/pdf" }, "publications");

      // Assert
      expect(mockGetContainerClient).toHaveBeenCalledWith("publications");
      expect(mockUploadData).toHaveBeenCalledWith(Buffer.from("pdf"), {
        blobHTTPHeaders: { blobContentMD5: new Uint8Array(md5), blobContentType: "application/pdf" }
      });
    });

    it("should upload to the artefact container without a content type by default", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockUploadData.mockResolvedValue({});
      const md5 = Buffer.from("0123456789abcdef");
      const { uploadBlobWithMd5 } = await import("./blob-client.js");

      // Act
      await uploadBlobWithMd5("abc123", Buffer.from("{}"), { contentMd5: md5 });

      // Assert
      expect(mockGetContainerClient).toHaveBeenCalledWith("artefact");
      expect(mockUploadData).toHaveBeenCalledWith(Buffer.from("{}"), { blobHTTPHeaders: { blobContentMD5: new Uint8Array(md5) } });
    });
  });

  describe("getBlobChecksum", () => {
    it("should return the size and the base64 MD5 when the blob exists", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockGetProperties.mockResolvedValue({ contentLength: 3, contentMD5: new Uint8Array([1, 2, 3]) });
      const { getBlobChecksum } = await import("./blob-client.js");

      // Act
      const result = await getBlobChecksum("abc123.pdf", "publications");

      // Assert
      expect(result).toEqual({ size: 3, contentMd5: Buffer.from([1, 2, 3]).toString("base64") });
      expect(mockGetContainerClient).toHaveBeenCalledWith("publications");
    });

    it("should leave the MD5 undefined when the blob has none", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockGetProperties.mockResolvedValue({});
      const { getBlobChecksum } = await import("./blob-client.js");

      // Act
      const result = await getBlobChecksum("abc123");

      // Assert
      expect(result).toEqual({ size: 0, contentMd5: undefined });
    });

    it("should return null when the blob is not found (404)", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockGetProperties.mockRejectedValue(Object.assign(new Error("BlobNotFound"), { statusCode: 404 }));
      const { getBlobChecksum } = await import("./blob-client.js");

      // Act & Assert
      await expect(getBlobChecksum("missing")).resolves.toBeNull();
    });

    it("should propagate non-404 errors", async () => {
      // Arrange
      vi.stubEnv("AZURE_STORAGE_CONNECTION_STRING", "conn-string");
      mockGetProperties.mockRejectedValue(Object.assign(new Error("Server error"), { statusCode: 500 }));
      const { getBlobChecksum } = await import("./blob-client.js");

      // Act & Assert
      await expect(getBlobChecksum("abc123")).rejects.toThrow("Server error");
    });
  });
});

function buildConnectionString() {
  const accountKey = randomBytes(64).toString("base64");
  return `DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=${accountKey};BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;`;
}
