import { createHash } from "node:crypto";
import type { BlobChecksum } from "@hmcts/azure-blob";
import { validateListTypeJson } from "@hmcts/list-types-common";
import { PUBLICATION_FAILURE_REASON, type PublicationFailureReason } from "./mapping.js";
import type { PublicationReferenceData } from "./reference-data.js";
import { EntryChecksumError, FILE_STATUS, type FileBundle, FileBundleError, type ManifestFile } from "./source.js";

// validateListTypeJson reports a list type with no schema package this way; such a payload has nothing to check against
const NO_SCHEMA_MESSAGE = "No JSON schema available";

// The bytes of a file named in the manifest, checked against the manifest's status and size and the zip's CRC-32
export async function readVerifiedFile(bundle: FileBundle, file: ManifestFile): Promise<VerifiedFile> {
  if (file.status === FILE_STATUS.NOT_FOUND || (file.status === FILE_STATUS.FOUND && !file.path)) {
    return { kind: "failed", reason: PUBLICATION_FAILURE_REASON.FILE_MISSING, detail: "not found in OG CaTH" };
  }
  if (file.status !== FILE_STATUS.FOUND || !file.path) {
    return { kind: "failed", reason: PUBLICATION_FAILURE_REASON.FILE_ERROR, detail: "OG CaTH could not read the file" };
  }

  let buffer: Buffer;
  try {
    buffer = await bundle.readEntry(file.path);
  } catch (error) {
    if (error instanceof EntryChecksumError)
      return { kind: "failed", reason: PUBLICATION_FAILURE_REASON.FILE_CHECKSUM_MISMATCH, detail: "CRC-32 check failed" };
    if (error instanceof FileBundleError) return { kind: "failed", reason: PUBLICATION_FAILURE_REASON.FILE_MISSING, detail: "not in the zip" };
    return { kind: "failed", reason: PUBLICATION_FAILURE_REASON.FILE_ERROR, detail: "could not be read from the zip" };
  }

  const isSizeChecked = typeof file.size === "number";
  if (isSizeChecked && file.size !== buffer.length) {
    return { kind: "failed", reason: PUBLICATION_FAILURE_REASON.FILE_SIZE_MISMATCH, detail: `expected ${file.size} bytes, got ${buffer.length}` };
  }
  // With no size in the manifest the file is checked by the zip's CRC-32 only; it is still copied, and counted as such
  return { kind: "verified", buffer, md5: md5(buffer), sha256: sha256(buffer), isSizeChecked };
}

// The payload's JSON, or undefined when it is not valid JSON
export function parsePayload(buffer: Buffer): { json: unknown } | undefined {
  try {
    return { json: JSON.parse(buffer.toString("utf8")) };
  } catch {
    return undefined;
  }
}

// Where AI CaTH has a schema for the list type, the payload must pass it. The detail names the first failing path
// and rule, never a value from the payload. Validators built on createJsonValidator report errors as
// "field.path: message" strings, the others as Ajv error objects.
export async function validatePayload(json: unknown, listTypeId: number, reference: PublicationReferenceData): Promise<PayloadResult> {
  const result = await validateListTypeJson(String(listTypeId), json, reference.listTypes);
  if (result.isValid) return { kind: "valid" };

  const first = toSchemaError(result.errors[0]);
  if (first?.message?.startsWith(NO_SCHEMA_MESSAGE)) return { kind: "valid" };
  return {
    kind: "invalid",
    detail: first?.instancePath !== undefined ? `schema: ${first.instancePath || "/"} ${first.message ?? ""}`.trim() : "schema validation failed"
  };
}

// Bytes made in AI CaTH (a transformed payload), hashed as a file read from OG CaTH is
export function toVerified(buffer: Buffer, isSizeChecked: boolean): Verified {
  return { kind: "verified", buffer, md5: md5(buffer), sha256: sha256(buffer), isSizeChecked };
}

// The read-back must match the bytes uploaded: the same length, and the MD5 uploaded with them
export function isReadBackMatch(checksum: BlobChecksum | null, verified: { buffer: Buffer; md5: Buffer }): boolean {
  return checksum !== null && checksum.size === verified.buffer.length && checksum.contentMd5 === verified.md5.toString("base64");
}

function toSchemaError(value: unknown): SchemaError | undefined {
  if (typeof value === "string") return fromErrorString(value);
  if (typeof value !== "object" || value === null) return undefined;
  const error = value as Record<string, unknown>;
  const isSchemaError =
    (error.instancePath === undefined || typeof error.instancePath === "string") && (error.message === undefined || typeof error.message === "string");
  return isSchemaError ? (error as SchemaError) : undefined;
}

// "a.b.0.c: must have required property 'x'" becomes the path /a/b/0/c; "root: ..." is the whole payload
function fromErrorString(value: string): SchemaError {
  if (value.startsWith(NO_SCHEMA_MESSAGE)) return { message: value };
  const separator = value.indexOf(": ");
  if (separator === -1) return { message: value };
  const field = value.slice(0, separator);
  return { instancePath: field === "root" ? "" : `/${field.replaceAll(".", "/")}`, message: value.slice(separator + 2) };
}

export function md5(buffer: Buffer): Buffer {
  return createHash("md5").update(buffer).digest();
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export type VerifiedFile =
  | { kind: "verified"; buffer: Buffer; md5: Buffer; sha256: string; isSizeChecked: boolean }
  | { kind: "failed"; reason: PublicationFailureReason; detail: string };

type Verified = Extract<VerifiedFile, { kind: "verified" }>;

type PayloadResult = { kind: "valid" } | { kind: "invalid"; detail: string };

interface SchemaError {
  instancePath?: string;
  message?: string;
}
