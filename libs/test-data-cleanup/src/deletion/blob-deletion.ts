import path from "node:path";
import { CONTAINER, type ContainerName, deleteBlob } from "@hmcts/azure-blob";

// Bounds the number of storage requests in flight when a clean-up matches many artefacts
const BATCH_SIZE = 10;

// An artefact's files are: the raw upload (stored as {id}, or {id}{ext} for older uploads) and the generated PDF and Excel files
export async function deleteArtefactBlobs(artefacts: ArtefactBlobRef[]): Promise<BlobDeletionResult> {
  const result: BlobDeletionResult = { artefact: 0, publications: 0, failures: [] };

  for (let start = 0; start < artefacts.length; start += BATCH_SIZE) {
    const batch = artefacts.slice(start, start + BATCH_SIZE);
    const outcomes = await Promise.all(batch.map(deleteBlobsForArtefact));
    for (const outcome of outcomes) {
      result.artefact += outcome.artefact;
      result.publications += outcome.publications;
      if (outcome.failure) {
        result.failures.push(outcome.failure);
      }
    }
  }

  return result;
}

async function deleteBlobsForArtefact(artefact: ArtefactBlobRef): Promise<ArtefactOutcome> {
  const blobs = blobsFor(artefact);
  const settled = await Promise.allSettled(blobs.map((blob) => deleteBlob(blob.name, blob.container)));

  const outcome: ArtefactOutcome = { artefact: 0, publications: 0 };
  const errors: string[] = [];

  settled.forEach((result, index) => {
    if (result.status === "rejected") {
      errors.push(`${blobs[index].container}/${blobs[index].name}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
      return;
    }
    if (result.value) {
      outcome[blobs[index].container === CONTAINER.PUBLICATIONS ? "publications" : "artefact"] += 1;
    }
  });

  if (errors.length > 0) {
    console.error(`Failed to delete files for artefact ${artefact.artefactId}:`, errors);
    outcome.failure = { artefactId: artefact.artefactId, error: errors.join("; ") };
  }

  return outcome;
}

function blobsFor(artefact: ArtefactBlobRef): { name: string; container: ContainerName }[] {
  const legacyExtension = (artefact.sourceArtefactId && path.extname(artefact.sourceArtefactId)) || ".pdf";
  return [
    { name: artefact.artefactId, container: CONTAINER.ARTEFACT },
    { name: `${artefact.artefactId}${legacyExtension}`, container: CONTAINER.ARTEFACT },
    { name: `${artefact.artefactId}.pdf`, container: CONTAINER.PUBLICATIONS },
    { name: `${artefact.artefactId}.xlsx`, container: CONTAINER.PUBLICATIONS }
  ];
}

interface ArtefactOutcome {
  artefact: number;
  publications: number;
  failure?: BlobFailure;
}

export interface ArtefactBlobRef {
  artefactId: string;
  sourceArtefactId: string | null;
}

export interface BlobFailure {
  artefactId: string;
  error: string;
}

export interface BlobDeletionResult {
  artefact: number;
  publications: number;
  failures: BlobFailure[];
}
