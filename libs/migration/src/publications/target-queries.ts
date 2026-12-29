import { prisma } from "@hmcts/postgres-prisma";
import { supersedeKey, type TargetArtefact, type TargetSearch } from "./mapping.js";

const SNAPSHOT_FIELDS = {
  type: true,
  locationId: true,
  listTypeId: true,
  contentDate: true,
  sensitivity: true,
  language: true,
  displayFrom: true,
  displayTo: true,
  lastReceivedDate: true,
  isFlatFile: true,
  provenance: true,
  supersededCount: true,
  sourceArtefactId: true
} as const;

// The last received date of each artefact already in AI CaTH with one of these IDs
export async function findExistingArtefacts(artefactIds: string[]): Promise<Map<string, Date>> {
  if (artefactIds.length === 0) return new Map();
  const artefacts = await prisma.artefact.findMany({ where: { artefactId: { in: artefactIds } }, select: { artefactId: true, lastReceivedDate: true } });
  return new Map(artefacts.map(({ artefactId, lastReceivedDate }) => [artefactId, lastReceivedDate]));
}

// The AI CaTH artefact holding each supersede key, so an OG CaTH artefact with another ID but the same key is skipped
export async function findSupersedeKeyHolders(artefacts: TargetArtefact[]): Promise<Map<string, string>> {
  if (artefacts.length === 0) return new Map();
  const holders = await prisma.artefact.findMany({
    where: {
      OR: artefacts.map(({ locationId, listTypeId, contentDate, language, provenance }) => ({ locationId, listTypeId, contentDate, language, provenance }))
    },
    select: { artefactId: true, locationId: true, listTypeId: true, contentDate: true, language: true, provenance: true }
  });
  return new Map(holders.map((holder) => [supersedeKey(holder), holder.artefactId]));
}

// One transaction, so the artefact and its search rows are written together. The OG CaTH ID, last received date
// and superseded count are kept; nothing is superseded, notified or pushed to third parties. An update can hold
// back some fields (see finaliseMigratedArtefact) until its files are in place.
export async function writeMigratedArtefact(artefact: TargetArtefact, search: TargetSearch[], heldBack: HeldBackFields = {}): Promise<void> {
  const { listTypeName: _listTypeName, artefactId, ...fields } = artefact;
  const written = { ...fields, ...heldBack };
  await prisma.$transaction(async (tx) => {
    await tx.artefact.upsert({ where: { artefactId }, create: { artefactId, ...written }, update: written });
    await tx.artefactSearch.deleteMany({ where: { artefactId } });
    if (search.length > 0) {
      await tx.artefactSearch.createMany({ data: search.map((row) => ({ artefactId, ...row })) });
    }
  });
}

// The fields an update held back, written once its files have replaced AI CaTH's
export async function finaliseMigratedArtefact(artefact: TargetArtefact): Promise<void> {
  await prisma.artefact.update({
    where: { artefactId: artefact.artefactId },
    data: { sensitivity: artefact.sensitivity, lastReceivedDate: artefact.lastReceivedDate }
  });
}

// AI CaTH's row and search rows before an update, so they can be put back if its files cannot be replaced
export async function findArtefactSnapshot(artefactId: string): Promise<ArtefactSnapshot | null> {
  const row = await prisma.artefact.findUnique({
    where: { artefactId },
    select: { ...SNAPSHOT_FIELDS, artefactSearches: { select: { caseNumber: true, caseName: true } } }
  });
  if (!row) return null;
  const { artefactSearches, ...fields } = row;
  return { fields, search: artefactSearches };
}

export async function restoreArtefactSnapshot(artefactId: string, snapshot: ArtefactSnapshot): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.artefact.update({ where: { artefactId }, data: snapshot.fields });
    await tx.artefactSearch.deleteMany({ where: { artefactId } });
    if (snapshot.search.length > 0) {
      await tx.artefactSearch.createMany({ data: snapshot.search.map((row) => ({ artefactId, ...row })) });
    }
  });
}

export interface ArtefactSnapshot {
  fields: Omit<TargetArtefact, "artefactId" | "listTypeName">;
  search: TargetSearch[];
}

export type HeldBackFields = Partial<Pick<TargetArtefact, "sensitivity" | "lastReceivedDate">>;
