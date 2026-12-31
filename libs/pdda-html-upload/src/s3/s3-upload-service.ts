import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { S3UploadResult } from "../types.js";
import { createS3Client } from "./s3-client.js";

export async function uploadHtmlToS3(fileBuffer: Buffer, originalFilename: string, correlationId?: string): Promise<S3UploadResult> {
  const s3Client = createS3Client();
  const bucketName = process.env.AWS_S3_XHIBIT_BUCKET_NAME;
  const prefix = process.env.AWS_S3_XHIBIT_PREFIX || "pdda-html/";

  if (!bucketName) {
    throw new Error("AWS S3 bucket name not configured");
  }

  const now = new Date();
  const s3Key = `${prefix}${originalFilename}`;

  try {
    const putCommand = new PutObjectCommand({
      Bucket: bucketName,
      Key: s3Key,
      Body: fileBuffer,
      ContentType: "text/html",
      Metadata: {
        originalFilename,
        correlationId: correlationId || "",
        uploadTimestamp: now.toISOString()
      }
    });

    await s3Client.send(putCommand);

    return {
      success: true,
      s3Key,
      bucketName
    };
  } catch (error) {
    console.error("S3 upload failed:", {
      error: error instanceof Error ? error.message : "Unknown error",
      bucketName,
      s3Key,
      correlationId,
      ...extractAwsErrorDetails(error)
    });
    throw new Error("The file could not be uploaded to storage. Try again.");
  }
}

function extractAwsErrorDetails(error: unknown): Record<string, unknown> {
  if (!error || typeof error !== "object") {
    return {};
  }
  const awsError = error as AwsSdkError;
  return {
    ...(awsError.$response && { statusCode: awsError.$response.statusCode, headers: awsError.$response.headers }),
    ...(awsError.$metadata && { metadata: awsError.$metadata }),
    ...(awsError.Code && { awsErrorCode: awsError.Code }),
    ...(awsError.RequestId && { requestId: awsError.RequestId })
  };
}

interface AwsSdkError {
  $response?: { statusCode?: number; headers?: unknown };
  $metadata?: object;
  Code?: string;
  RequestId?: string;
}
