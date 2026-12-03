import type { NewFailure, NewNote } from "../run/run-queries.js";
import { deleteBlobs, readBackup, restoreBlob, stagingBlobFor, type TargetBlob, targetBlobFor, uploadVerified } from "./blob-copy.js";
import { errorName } from "./error-name.js";
import { parsePayload, readVerifiedFile, toVerified, type VerifiedFile, validatePayload } from "./file-verification.js";
import {
  type MappingResult,
  PUBLICATION_FAILURE_REASON,
  PUBLICATION_NOTE_KIND,
  PUBLICATION_RECORD_TYPE,
  PUBLICATION_SKIP_REASON,
  supersedeKey,
  type TargetArtefact,
  type TargetSearch
} from "./mapping.js";
import { applyPayloadTransforms } from "./payload-transforms.js";
import { type ArtefactOutcome, artefactExcluded, artefactNotMigrated, type RecordOutcome } from "./publication-tally.js";
import type { PublicationReferenceData } from "./reference-data.js";
import { FILE_STATUS, FILE_TYPE, type FileBundle, type ManifestEntry, type ManifestFile } from "./source.js";
import { type ArtefactSnapshot, finaliseMigratedArtefact, findArtefactSnapshot, restoreArtefactSnapshot, writeMigratedArtefact } from "./target-queries.js";

const PAYLOAD_TYPES: string[] = [FILE_TYPE.JSON, FILE_TYPE.FLAT_FILE];
// Generated files AI CaTH has a slot for; an update removes AI CaTH's copy when OG CaTH no longer lists one
const GENERATED_TYPES: string[] = [FILE_TYPE.PDF, FILE_TYPE.EXCEL];
// Most open first. While an update is part way, the row carries the more restrictive of the old and new sensitivity.
const SENSITIVITY_ORDER = ["PUBLIC", "PRIVATE", "CLASSIFIED"];

// One artefact, in an order that leaves no orphan record: map, check the manifest, read and verify every file, then
// (migrations only) upload and read back each file, and only then write the database row. A dry run stops before
// the upload, so it writes nothing.
export async function processArtefact(
  artefactId: string,
  plan: MappingResult,
  entry: ManifestEntry | undefined,
  context: ArtefactContext
): Promise<ArtefactOutcome> {
  const files = entry?.files ?? [];
  const bytes = files.reduce((total, file) => total + (file.status === FILE_STATUS.FOUND && typeof file.size === "number" ? file.size : 0), 0);
  const notMigrated = (failure: Parameters<typeof artefactNotMigrated>[2], fileSkipReason: string = PUBLICATION_SKIP_REASON.ARTEFACT_NOT_MIGRATED) => ({
    ...artefactNotMigrated(artefactId, files.length, failure, fileSkipReason),
    bytes
  });

  if (plan.kind === "excluded") return { ...artefactExcluded(artefactId, files.length, plan), bytes };
  if (plan.kind === "failed") return notMigrated({ reason: plan.reason, detail: plan.detail });
  if (!entry) return notMigrated({ reason: PUBLICATION_FAILURE_REASON.FILE_MISSING, detail: context.missingDetail ?? "not in the manifest" });

  const { artefact, search } = plan;
  const existingReceived = context.existing.get(artefact.artefactId);
  if (existingReceived && artefact.lastReceivedDate <= existingReceived) {
    return notMigrated({ skipReason: PUBLICATION_SKIP_REASON.ALREADY_IN_AI_CATH }, PUBLICATION_SKIP_REASON.ALREADY_IN_AI_CATH);
  }
  const keyHolder = context.keyHolders.get(supersedeKey(artefact));
  if (!existingReceived && keyHolder && keyHolder !== artefact.artefactId) {
    return notMigrated({ skipReason: PUBLICATION_SKIP_REASON.SAME_PUBLICATION_IN_AI_CATH }, PUBLICATION_SKIP_REASON.SAME_PUBLICATION_IN_AI_CATH);
  }

  const payloadFile = files.find((file) => PAYLOAD_TYPES.includes(file.fileType));
  if (!payloadFile) return notMigrated({ reason: PUBLICATION_FAILURE_REASON.FILE_MISSING, detail: "no payload in the manifest" });

  const read = await readVerifiedFile(context.bundle, payloadFile);
  if (read.kind === "failed") return notMigrated({ reason: read.reason, detail: read.detail });
  const prepared = artefact.isFlatFile ? { payload: read, applied: [] } : await preparePayload(read, artefact, context.reference);
  if ("detail" in prepared) return notMigrated({ reason: PUBLICATION_FAILURE_REASON.INVALID_PAYLOAD, detail: prepared.detail });
  const { payload, applied } = prepared;
  const notes = applied.map(
    (transformId): NewNote => ({
      recordType: PUBLICATION_RECORD_TYPE.ARTEFACT,
      sourceId: artefact.artefactId,
      kind: PUBLICATION_NOTE_KIND.TRANSFORMED,
      reason: transformId
    })
  );

  const others = await Promise.all(files.filter((file) => file !== payloadFile).map((file) => planOtherFile(artefact.artefactId, file, context.bundle)));
  const copy: ArtefactCopy = { artefact, search, payloadFile, payload, others, bytes, notes };
  if (context.isDryRun) return toCopiedOutcome(copy, new Set(others.filter((other) => other.kind === "copy")));
  return existingReceived === undefined ? migrateNew(copy) : migrateUpdate(copy, context.runId);
}

// OG CaTH's JSON, changed where AI CaTH's schema needs a different shape, then checked against that schema. It is
// re-serialised only when a transform changed it, so an untouched payload keeps OG CaTH's exact bytes, and the
// transformed bytes are the ones hashed, uploaded and read back.
async function preparePayload(
  read: Verified,
  artefact: TargetArtefact,
  reference: ArtefactContext["reference"]
): Promise<{ payload: Verified; applied: string[] } | { detail: string }> {
  const parsed = parsePayload(read.buffer);
  if (!parsed) return { detail: "not valid JSON" };

  const transformed = applyPayloadTransforms(artefact.listTypeName, parsed.json);
  const validation = await validatePayload(transformed.payload, artefact.listTypeId, reference);
  if (validation.kind === "invalid") {
    return { detail: transformed.applied.length > 0 ? `${validation.detail} (after ${transformed.applied.join(", ")})` : validation.detail };
  }
  if (transformed.applied.length === 0) return { payload: read, applied: [] };
  return { payload: toVerified(Buffer.from(JSON.stringify(transformed.payload)), read.isSizeChecked), applied: transformed.applied };
}

async function planOtherFile(artefactId: string, file: ManifestFile, bundle: FileBundle): Promise<OtherFile> {
  if (file.fileType === FILE_TYPE.ADDITIONAL_PDF) return { file, kind: "skipped", reason: PUBLICATION_SKIP_REASON.ADDITIONAL_PDF_NOT_SUPPORTED };
  // AI CaTH can generate these itself, so a list OG CaTH never made one for still migrates
  if (file.status === FILE_STATUS.NOT_FOUND && GENERATED_TYPES.includes(file.fileType)) {
    return { file, kind: "skipped", reason: PUBLICATION_SKIP_REASON.NOT_IN_OG_CATH };
  }
  const target = targetBlobFor(artefactId, file.fileType);
  if (!target) return { file, kind: "failed", reason: PUBLICATION_FAILURE_REASON.FILE_ERROR, detail: `file type ${file.fileType} not supported` };
  const verified = await readVerifiedFile(bundle, file);
  return verified.kind === "failed" ? { file, kind: "failed", reason: verified.reason, detail: verified.detail } : { file, kind: "copy", target, verified };
}

// A new artefact has nothing in AI CaTH to protect: its files go straight to their names, and are removed again if
// the row cannot be written, so no blob is left that a row would point at
async function migrateNew(copy: ArtefactCopy): Promise<ArtefactOutcome> {
  const { artefact, payloadFile, payload, others } = copy;
  const payloadTarget = targetBlobFor(artefact.artefactId, payloadFile.fileType) as TargetBlob;
  const fail = async (reason: string, detail: string | undefined, uploaded: TargetBlob[]) => {
    await deleteBlobs(uploaded);
    return failed(copy, reason, detail);
  };

  if (!(await uploadVerified(payloadTarget, payload))) {
    return fail(PUBLICATION_FAILURE_REASON.FILE_VERIFY_FAILED, readBackDetail(payload), [payloadTarget]);
  }

  const copied: TargetBlob[] = [payloadTarget];
  const verifiedOthers = new Set<OtherFile>();
  for (const other of others) {
    if (other.kind !== "copy") continue;
    if (await uploadVerified(other.target, other.verified)) {
      copied.push(other.target);
      verifiedOthers.add(other);
    } else {
      await deleteBlobs([other.target]);
    }
  }

  try {
    await writeMigratedArtefact(artefact, copy.search);
  } catch (error) {
    console.error(`Migrate publications could not write an artefact: artefactId=${artefact.artefactId} error=${errorName(error)}`);
    return fail(PUBLICATION_FAILURE_REASON.WRITE_FAILED, undefined, copied);
  }

  return toCopiedOutcome(copy, verifiedOthers);
}

// An update never overwrites or deletes AI CaTH's files until the new ones have been uploaded under staging names
// and verified, and the row has been written. The row is first written with the more restrictive sensitivity and
// AI CaTH's last received date, so it never exposes the files more widely than either version allows, and a run
// that stops part way tries the update again. Only once the files are in place are those two fields brought up to
// date. A failure removes only the staged copies, and puts back AI CaTH's earlier file and row.
async function migrateUpdate(copy: ArtefactCopy, runId: string): Promise<ArtefactOutcome> {
  const { artefact, payloadFile, payload, others } = copy;
  const artefactId = artefact.artefactId;
  const payloadTarget = targetBlobFor(artefactId, payloadFile.fileType) as TargetBlob;
  const staged: TargetBlob[] = [];
  const fail = async (reason: string, detail: string | undefined) => {
    await deleteBlobs(staged);
    return failed(copy, reason, detail);
  };

  const stagedPayload = stagingBlobFor(payloadTarget, runId);
  staged.push(stagedPayload);
  if (!(await uploadVerified(stagedPayload, payload))) return fail(PUBLICATION_FAILURE_REASON.FILE_VERIFY_FAILED, readBackDetail(payload));

  const stagedOthers: CopyFile[] = [];
  for (const other of others) {
    if (other.kind !== "copy") continue;
    const stagedOther = stagingBlobFor(other.target, runId);
    staged.push(stagedOther);
    if (await uploadVerified(stagedOther, other.verified)) stagedOthers.push(other);
  }

  let snapshot: ArtefactSnapshot | null;
  let backups: Map<string, Buffer | null>;
  try {
    snapshot = await findArtefactSnapshot(artefactId);
    const targets = [payloadTarget, ...stagedOthers.map((other) => other.target)];
    backups = new Map(await Promise.all(targets.map(async (target) => [target.name, await readBackup(target)] as const)));
  } catch (error) {
    console.error(`Migrate publications could not read AI CaTH's copy before an update: artefactId=${artefactId} error=${errorName(error)}`);
    return fail(PUBLICATION_FAILURE_REASON.WRITE_FAILED, "AI CaTH's current copy could not be read, so it was left as it was");
  }
  if (!snapshot) return fail(PUBLICATION_FAILURE_REASON.WRITE_FAILED, "no longer in AI CaTH; it is migrated as new on the next run");

  try {
    await writeMigratedArtefact(artefact, copy.search, {
      sensitivity: moreRestrictive(snapshot.fields.sensitivity, artefact.sensitivity),
      lastReceivedDate: snapshot.fields.lastReceivedDate
    });
  } catch (error) {
    console.error(`Migrate publications could not write an artefact: artefactId=${artefactId} error=${errorName(error)}`);
    return fail(PUBLICATION_FAILURE_REASON.WRITE_FAILED, undefined);
  }

  if (!(await uploadVerified(payloadTarget, payload))) {
    const isRestored = await restoreBlob(payloadTarget, backups.get(payloadTarget.name) ?? null);
    await restoreArtefactSnapshot(artefactId, snapshot).catch((error: unknown) =>
      console.error(`Migrate publications could not restore an artefact after a failed update: artefactId=${artefactId} error=${errorName(error)}`)
    );
    return fail(
      PUBLICATION_FAILURE_REASON.FILE_VERIFY_FAILED,
      isRestored ? `${readBackDetail(payload)}; AI CaTH's earlier version was kept` : `${readBackDetail(payload)}; AI CaTH's earlier file could not be put back`
    );
  }

  const replaced = new Set<OtherFile>();
  for (const other of stagedOthers) {
    if (await uploadVerified(other.target, other.verified)) replaced.add(other);
    else await restoreBlob(other.target, backups.get(other.target.name) ?? null);
  }

  try {
    await finaliseMigratedArtefact(artefact);
  } catch (error) {
    console.error(`Migrate publications could not finish an update: artefactId=${artefactId} error=${errorName(error)}`);
    return fail(PUBLICATION_FAILURE_REASON.WRITE_FAILED, "the update was not finished; it is tried again on the next run");
  }

  await deleteBlobs(staged);
  await deleteUnlistedGeneratedFiles(artefactId, others);
  return toCopiedOutcome(copy, replaced);
}

// A generated file AI CaTH has from an earlier copy, but OG CaTH no longer lists at all, is removed so the two match.
// One OG CaTH lists but that could not be read or copied is kept, and reported as a file failure.
async function deleteUnlistedGeneratedFiles(artefactId: string, others: OtherFile[]): Promise<void> {
  const listed = new Set(others.map((other) => other.file.fileType));
  const unlisted = GENERATED_TYPES.filter((fileType) => !listed.has(fileType)).flatMap((fileType) => targetBlobFor(artefactId, fileType) ?? []);
  await deleteBlobs(unlisted);
}

function moreRestrictive(current: string, incoming: string): string {
  const rank = (sensitivity: string) => {
    const index = SENSITIVITY_ORDER.indexOf(sensitivity);
    return index === -1 ? SENSITIVITY_ORDER.length : index;
  };
  return rank(current) >= rank(incoming) ? current : incoming;
}

function failed(copy: ArtefactCopy, reason: string, detail: string | undefined): ArtefactOutcome {
  const fileCount = copy.others.length + 1;
  return { ...artefactNotMigrated(copy.artefact.artefactId, fileCount, { reason, detail }, PUBLICATION_SKIP_REASON.ARTEFACT_NOT_MIGRATED), bytes: copy.bytes };
}

function toCopiedOutcome(copy: ArtefactCopy, copiedOthers: Set<OtherFile>): ArtefactOutcome {
  const outcomes = copy.others.map((other) => toOtherOutcome(copy.artefact.artefactId, other, copiedOthers.has(other)));
  const copiedFiles = [copy.payload, ...[...copiedOthers].flatMap((other) => (other.kind === "copy" ? [other.verified] : []))];
  return {
    artefact: { kind: "migrated" },
    files: [{ kind: "migrated" }, ...outcomes.map(({ outcome }) => outcome)],
    failures: outcomes.flatMap(({ failure }) => (failure ? [failure] : [])),
    notes: copy.notes,
    bytes: copy.bytes,
    bytesCopied: copiedFiles.reduce((total, file) => total + file.buffer.length, 0),
    checksumOnlyFiles: copiedFiles.filter((file) => !file.isSizeChecked).length
  };
}

function toOtherOutcome(artefactId: string, other: OtherFile, isCopied: boolean): { outcome: RecordOutcome; failure?: NewFailure } {
  if (other.kind === "skipped") return { outcome: { kind: "skipped", reason: other.reason } };
  if (other.kind === "copy" && isCopied) return { outcome: { kind: "migrated" } };

  const reason = other.kind === "failed" ? other.reason : PUBLICATION_FAILURE_REASON.FILE_VERIFY_FAILED;
  const detail = other.kind === "failed" ? other.detail : readBackDetail(other.verified);
  return {
    outcome: { kind: "failed" },
    failure: { recordType: PUBLICATION_RECORD_TYPE.FILE, sourceId: other.file.fileName || other.file.fileType, parentSourceId: artefactId, reason, detail }
  };
}

function readBackDetail(file: Verified): string {
  return `read-back did not match (sha256 ${file.sha256})`;
}

export interface ArtefactContext {
  runId: string;
  bundle: FileBundle;
  reference: PublicationReferenceData;
  existing: Map<string, Date>;
  keyHolders: Map<string, string>;
  isDryRun: boolean;
  // Why an artefact with no manifest entry is missing, once every range it could be in has been tried
  missingDetail?: string;
}

type Verified = Extract<VerifiedFile, { kind: "verified" }>;

type CopyFile = { file: ManifestFile; kind: "copy"; target: TargetBlob; verified: Verified };

type OtherFile = { file: ManifestFile; kind: "skipped"; reason: string } | { file: ManifestFile; kind: "failed"; reason: string; detail: string } | CopyFile;

interface ArtefactCopy {
  artefact: TargetArtefact;
  search: TargetSearch[];
  payloadFile: ManifestFile;
  payload: Verified;
  others: OtherFile[];
  bytes: number;
  notes: NewNote[];
}
