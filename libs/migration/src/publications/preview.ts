import { mapPublication, type PublicationExclusionReason, type PublicationFailureReason, supersedeKey, type TargetArtefact } from "./mapping.js";
import type { PublicationMigrationOptions } from "./options-validation.js";
import { loadPublicationReferenceData } from "./reference-data.js";
import { filterPublications, isExpired, summariseSource } from "./selection.js";
import { FILE_TYPE, PublicationSourceUnavailableError, type SourcePublication } from "./source.js";
import { createPublicationSource } from "./source-factory.js";
import { findExistingArtefacts, findSupersedeKeyHolders } from "./target-queries.js";

const LOOKUP_BATCH_SIZE = 500;

// The contract has no count or manifest-only endpoint, so the metadata is fetched to count the selection. Callers
// run this once per admin action (Start migration) and keep the result, so the confirmation page and its reloads
// never fetch OG CaTH's whole catalogue again. Generated PDF and Excel files, and their sizes, are only known once a
// run downloads each day's files, so they are not counted here.
export async function previewPublicationMigration(options: PublicationMigrationOptions): Promise<PublicationPreviewResult> {
  const fetched = await fetchInteractive();
  if (fetched.kind !== "fetched") return fetched;

  const selected = filterPublications(fetched.publications, options);
  if (options.scope === "INDIVIDUAL" && selected.length === 0) return { kind: "not-found" };

  const summary = summariseSource(selected);
  const counts = {
    artefacts: summary.artefacts,
    jsonPayloads: summary.artefacts - summary.flatFiles,
    flatFiles: summary.flatFiles,
    payloadKb: summary.payloadKb
  };
  if (options.scope !== "INDIVIDUAL") return { kind: "ready", counts };

  const [publication] = selected;
  const plan = mapPublication(publication, await loadPublicationReferenceData());
  return {
    kind: "ready",
    counts,
    publication: toPreviewPublication(publication, plan.kind === "mapped" ? [] : [{ reason: plan.reason, detail: plan.detail }])
  };
}

// Check for new data: what a run with these options would find to migrate, without reading any file or writing a
// run. Each selected artefact is not yet in AI CaTH, newer in OG CaTH, already in AI CaTH (by ID, or the same
// publication under another ID), or cannot be mapped.
export async function checkForNewPublications(options: PublicationMigrationOptions): Promise<NewDataCheckResult> {
  const fetched = await fetchInteractive();
  if (fetched.kind !== "fetched") return fetched;

  const selected = filterPublications(fetched.publications, options);
  const reference = await loadPublicationReferenceData();
  const counts: NewDataCounts = { selected: selected.length, notInAiCath: 0, newerInOgCath: 0, alreadyInAiCath: 0, cannotBeMapped: 0, payloadKb: 0 };

  for (let start = 0; start < selected.length; start += LOOKUP_BATCH_SIZE) {
    const batch = selected.slice(start, start + LOOKUP_BATCH_SIZE);
    const mapped = batch.flatMap((publication) => {
      const plan = mapPublication(publication, reference);
      return plan.kind === "mapped" ? [{ publication, artefact: plan.artefact }] : [];
    });
    counts.cannotBeMapped += batch.length - mapped.length;

    const artefacts = mapped.map(({ artefact }) => artefact);
    const [existing, keyHolders] = await Promise.all([
      findExistingArtefacts(artefacts.map(({ artefactId }) => artefactId)),
      findSupersedeKeyHolders(artefacts)
    ]);
    for (const { publication, artefact } of mapped) {
      const status = classify(artefact, existing, keyHolders);
      counts[status]++;
      if (status === "notInAiCath" || status === "newerInOgCath") counts.payloadKb += publication.payloadSize ?? 0;
    }
  }

  return { kind: "checked", counts };
}

async function fetchInteractive(): Promise<{ kind: "fetched"; publications: SourcePublication[] } | NotConfigured | Unavailable> {
  const source = createPublicationSource();
  if (!source) return { kind: "not-configured" };
  try {
    return { kind: "fetched", publications: await source.fetchPublications("interactive") };
  } catch (error) {
    if (error instanceof PublicationSourceUnavailableError) return { kind: "unavailable", reason: error.reason === "timeout" ? "timeout" : "unreachable" };
    throw error;
  }
}

function classify(artefact: TargetArtefact, existing: Map<string, Date>, keyHolders: Map<string, string>): NewDataStatus {
  const received = existing.get(artefact.artefactId);
  if (received) return artefact.lastReceivedDate > received ? "newerInOgCath" : "alreadyInAiCath";
  const holder = keyHolders.get(supersedeKey(artefact));
  return holder && holder !== artefact.artefactId ? "alreadyInAiCath" : "notInAiCath";
}

function toPreviewPublication(publication: SourcePublication, mappingErrors: PreviewPublication["mappingErrors"]): PreviewPublication {
  const isFlatFile = publication.isFlatFile === true;
  return {
    artefactId: publication.artefactId,
    listType: publication.listType ?? "",
    locationId: publication.locationId ?? "",
    provenance: publication.provenance ?? "",
    type: publication.type ?? "",
    sensitivity: publication.sensitivity ?? "",
    language: publication.language ?? "",
    contentDate: publication.contentDate ?? undefined,
    displayFrom: publication.displayFrom ?? undefined,
    displayTo: publication.displayTo ?? undefined,
    lastReceivedDate: publication.lastReceivedDate ?? undefined,
    isExpired: isExpired(publication),
    isFlatFile,
    sourceArtefactId: publication.sourceArtefactId ?? undefined,
    mappingErrors,
    payload: {
      fileType: isFlatFile ? FILE_TYPE.FLAT_FILE : FILE_TYPE.JSON,
      fileName: publication.sourceArtefactId || publication.artefactId,
      payloadKb: publication.payloadSize ?? 0
    }
  };
}

type NewDataStatus = "notInAiCath" | "newerInOgCath" | "alreadyInAiCath";

export interface NewDataCounts {
  selected: number;
  notInAiCath: number;
  newerInOgCath: number;
  alreadyInAiCath: number;
  cannotBeMapped: number;
  // OG CaTH payload size, in kilobytes, of what would be migrated
  payloadKb: number;
}

export interface PreviewPublication {
  artefactId: string;
  listType: string;
  locationId: string;
  provenance: string;
  type: string;
  sensitivity: string;
  language: string;
  contentDate?: string;
  displayFrom?: string;
  displayTo?: string;
  lastReceivedDate?: string;
  isExpired: boolean;
  isFlatFile: boolean;
  sourceArtefactId?: string;
  // Failures, or why the publication is left out on purpose
  mappingErrors: { reason: PublicationFailureReason | PublicationExclusionReason; detail?: string }[];
  payload: { fileType: string; fileName: string; payloadKb: number };
}

export interface PreviewCounts {
  artefacts: number;
  jsonPayloads: number;
  flatFiles: number;
  payloadKb: number;
}

type NotConfigured = { kind: "not-configured" };

// timeout: OG CaTH answered too slowly for a web request; unreachable: anything else
type Unavailable = { kind: "unavailable"; reason: "timeout" | "unreachable" };

export type PublicationPreviewResult =
  | { kind: "ready"; counts: PreviewCounts; publication?: PreviewPublication }
  | { kind: "not-found" }
  | Unavailable
  | NotConfigured;

export type NewDataCheckResult = { kind: "checked"; counts: NewDataCounts } | Unavailable | NotConfigured;
