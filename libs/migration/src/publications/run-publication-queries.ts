import { prisma } from "@hmcts/postgres-prisma";
import type { TargetArtefact } from "./mapping.js";

export function toRunPublication(artefact: TargetArtefact): NewRunPublication {
  return {
    artefactId: artefact.artefactId,
    locationId: Number(artefact.locationId),
    listTypeName: artefact.listTypeName,
    provenance: artefact.provenance,
    type: artefact.type,
    sensitivity: artefact.sensitivity,
    language: artefact.language,
    isFlatFile: artefact.isFlatFile,
    contentDate: artefact.contentDate,
    displayFrom: artefact.displayFrom,
    displayTo: artefact.displayTo
  };
}

// skipDuplicates: a chunk retried after a crash may repeat an artefact the run already recorded
export async function recordRunPublications(runId: string, publications: NewRunPublication[]): Promise<void> {
  if (publications.length === 0) return;
  await prisma.migrationRunPublication.createMany({ data: publications.map((publication) => ({ ...publication, runId })), skipDuplicates: true });
}

export async function countRunPublications(runId: string): Promise<number> {
  return prisma.migrationRunPublication.count({ where: { runId } });
}

// With the AI CaTH location and list type names, which the run itself does not store. A location or list type
// removed since the run has no name.
export async function findRunPublications(runId: string): Promise<RunPublication[]> {
  const publications = await prisma.migrationRunPublication.findMany({
    where: { runId },
    orderBy: [{ locationId: "asc" }, { contentDate: "asc" }, { artefactId: "asc" }],
    select: {
      artefactId: true,
      locationId: true,
      listTypeName: true,
      provenance: true,
      type: true,
      sensitivity: true,
      language: true,
      isFlatFile: true,
      contentDate: true,
      displayFrom: true,
      displayTo: true
    }
  });
  const locationIds = [...new Set(publications.map(({ locationId }) => locationId))];
  const listTypeNames = [...new Set(publications.map(({ listTypeName }) => listTypeName))];
  const [locations, listTypes] = await Promise.all([
    prisma.location.findMany({ where: { locationId: { in: locationIds } }, select: { locationId: true, name: true } }),
    prisma.listType.findMany({ where: { name: { in: listTypeNames } }, select: { name: true, friendlyName: true } })
  ]);
  const locationNames = new Map(locations.map(({ locationId, name }) => [locationId, name]));
  const friendlyNames = new Map(listTypes.map(({ name, friendlyName }) => [name, friendlyName]));

  return publications.map((publication) => ({
    ...publication,
    locationName: locationNames.get(publication.locationId) ?? "",
    listTypeFriendlyName: friendlyNames.get(publication.listTypeName) ?? ""
  }));
}

export interface NewRunPublication {
  artefactId: string;
  locationId: number;
  listTypeName: string;
  provenance: string;
  type: string;
  sensitivity: string;
  language: string;
  isFlatFile: boolean;
  contentDate: Date;
  displayFrom: Date | null;
  displayTo: Date | null;
}

export interface RunPublication extends NewRunPublication {
  locationName: string;
  listTypeFriendlyName: string;
}
