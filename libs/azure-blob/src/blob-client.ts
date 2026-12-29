import { ManagedIdentityCredential } from "@azure/identity";
import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob";

export const CONTAINER = {
  ARTEFACT: "artefact",
  FILES: "files",
  PUBLICATIONS: "publications"
} as const;

export type ContainerName = (typeof CONTAINER)[keyof typeof CONTAINER];

let managedIdentityCredential: ManagedIdentityCredential | undefined;
let hasLoggedAuthMode = false;

function createBlobServiceClient(): BlobServiceClient {
  const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (connectionString) {
    logAuthMode("connection-string");
    return BlobServiceClient.fromConnectionString(connectionString);
  }

  const accountName = process.env.AZURE_STORAGE_ACCOUNT_NAME;
  if (!accountName) {
    throw new Error("AZURE_STORAGE_ACCOUNT_NAME is required when AZURE_STORAGE_CONNECTION_STRING is not set");
  }

  const accountKey = process.env.AZURE_STORAGE_ACCOUNT_KEY;
  if (accountKey) {
    logAuthMode("shared-key");
    const credential = new StorageSharedKeyCredential(accountName, accountKey);
    return new BlobServiceClient(`https://${accountName}.blob.core.windows.net`, credential);
  }

  logAuthMode("managed-identity");
  return new BlobServiceClient(`https://${accountName}.blob.core.windows.net`, getManagedIdentityCredential());
}

function logAuthMode(mode: AuthMode): void {
  if (hasLoggedAuthMode) {
    return;
  }
  hasLoggedAuthMode = true;
  console.info(`[AzureBlob] Blob Storage auth mode: ${mode}`);
}

// Not DefaultAzureCredential: its EnvironmentCredential step always fails in the pod
// and is recorded as an exception on every token fetch.
function getManagedIdentityCredential(): ManagedIdentityCredential {
  if (!managedIdentityCredential) {
    managedIdentityCredential = new ManagedIdentityCredential({
      clientId: process.env.MANAGED_IDENTITY_CLIENT_ID || undefined
    });
  }
  return managedIdentityCredential;
}

export async function uploadBlob(blobName: string, buffer: Buffer, contentType?: string, containerName: ContainerName = CONTAINER.ARTEFACT): Promise<void> {
  const client = createBlobServiceClient();
  const containerClient = client.getContainerClient(containerName);
  await containerClient.createIfNotExists();
  const blobClient = containerClient.getBlockBlobClient(blobName);
  await blobClient.uploadData(buffer, {
    blobHTTPHeaders: contentType ? { blobContentType: contentType } : undefined
  });
}

export function getBlobUrl(blobName: string, containerName: ContainerName = CONTAINER.ARTEFACT): string {
  const client = createBlobServiceClient();
  return client.getContainerClient(containerName).getBlockBlobClient(blobName).url;
}

export async function downloadBlob(blobName: string, containerName: ContainerName = CONTAINER.ARTEFACT): Promise<Buffer | null> {
  const client = createBlobServiceClient();
  const containerClient = client.getContainerClient(containerName);
  const blobClient = containerClient.getBlobClient(blobName);

  try {
    const downloadResponse = await blobClient.download();
    const chunks: Buffer[] = [];
    for await (const chunk of downloadResponse.readableStreamBody as AsyncIterable<Buffer>) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  } catch (error) {
    if (error instanceof Error && "statusCode" in error && (error as { statusCode: number }).statusCode === 404) {
      return null;
    }
    throw error;
  }
}

export async function getBlobProperties(blobName: string, containerName: ContainerName = CONTAINER.ARTEFACT): Promise<{ size: number } | null> {
  const client = createBlobServiceClient();
  const containerClient = client.getContainerClient(containerName);
  const blobClient = containerClient.getBlobClient(blobName);

  try {
    const properties = await blobClient.getProperties();
    return { size: properties.contentLength ?? 0 };
  } catch (error) {
    if (error instanceof Error && "statusCode" in error && (error as { statusCode: number }).statusCode === 404) {
      return null;
    }
    throw error;
  }
}

// Resolves true when the blob was deleted and false when it did not exist, so callers can count the files removed
export async function deleteBlob(blobName: string, containerName: ContainerName = CONTAINER.ARTEFACT): Promise<boolean> {
  const client = createBlobServiceClient();
  const containerClient = client.getContainerClient(containerName);
  const blobClient = containerClient.getBlobClient(blobName);

  try {
    await blobClient.delete();
    return true;
  } catch (error) {
    if (error instanceof Error && "statusCode" in error && (error as { statusCode: number }).statusCode === 404) {
      return false;
    }
    throw error;
  }
}

// Stores the MD5 of the source bytes as the blob's Content-MD5, so a copied file can be checked against its source
// by reading the properties back with getBlobChecksum
export async function uploadBlobWithMd5(
  blobName: string,
  buffer: Buffer,
  { contentMd5, contentType }: { contentMd5: Buffer; contentType?: string },
  containerName: ContainerName = CONTAINER.ARTEFACT
): Promise<void> {
  const client = createBlobServiceClient();
  const containerClient = client.getContainerClient(containerName);
  await containerClient.createIfNotExists();
  const blobClient = containerClient.getBlockBlobClient(blobName);
  await blobClient.uploadData(buffer, {
    blobHTTPHeaders: { blobContentMD5: new Uint8Array(contentMd5), ...(contentType ? { blobContentType: contentType } : {}) }
  });
}

// contentMd5 is base64, or undefined when the blob was stored without one
export async function getBlobChecksum(blobName: string, containerName: ContainerName = CONTAINER.ARTEFACT): Promise<BlobChecksum | null> {
  const client = createBlobServiceClient();
  const blobClient = client.getContainerClient(containerName).getBlobClient(blobName);

  try {
    const properties = await blobClient.getProperties();
    return {
      size: properties.contentLength ?? 0,
      contentMd5: properties.contentMD5 ? Buffer.from(properties.contentMD5).toString("base64") : undefined
    };
  } catch (error) {
    if (error instanceof Error && "statusCode" in error && (error as { statusCode: number }).statusCode === 404) {
      return null;
    }
    throw error;
  }
}

type AuthMode = "connection-string" | "shared-key" | "managed-identity";

export interface BlobChecksum {
  size: number;
  contentMd5?: string;
}
