import path from "node:path";
import { CONTAINER, deleteBlob } from "@hmcts/azure-blob";
import { getLocationById } from "@hmcts/location";
import { prisma } from "@hmcts/postgres-prisma";
import { trackBackgroundTask } from "@hmcts/web-core";
import { PROVENANCE_LABELS, Provenance } from "../provenance.js";
import type { Artefact, ArtefactWithListType } from "./model.js";

const SJP_LIST_TYPE_NAMES = ["SJP_PRESS_LIST", "SJP_PUBLIC_LIST", "SJP_DELTA_PRESS_LIST", "SJP_DELTA_PUBLIC_LIST"];
const PUBLICATION_TYPE_LABELS = { json: "JSON", excel: "Excel", flatFile: "Flat File" } as const;
const EXCEL_FILE_NAME = /\.xlsx$/i;

export interface ArtefactSummary {
  artefactId: string;
  listType: string;
  displayFrom: string | null;
  displayTo: string | null;
  isFlatFile: boolean;
}

export interface ArtefactMetadata {
  artefactId: string;
  locationId: string;
  locationName: string;
  publicationType: string;
  listType: string;
  provenance: string;
  language: string;
  sensitivity: string;
  contentDate: string;
  displayFrom: string | null;
  displayTo: string | null;
}

export interface LocationWithPublicationCount {
  locationId: string;
  locationName: string;
  publicationCount: number;
}

export async function createArtefact(data: Artefact): Promise<{ artefactId: string; isUpdate: boolean }> {
  // The CaTH Inbound Publication API supersedes on court, content date, language,
  // list type and provenance — all five must match for an existing artefact to be overwritten.
  const existing = await prisma.artefact.findFirst({
    where: {
      locationId: data.locationId,
      listTypeId: data.listTypeId,
      contentDate: data.contentDate,
      language: data.language,
      provenance: data.provenance
    }
  });

  if (existing) {
    // Update existing artefact
    await prisma.artefact.update({
      where: { artefactId: existing.artefactId },
      data: {
        sensitivity: data.sensitivity,
        displayFrom: data.displayFrom,
        displayTo: data.displayTo,
        isFlatFile: data.isFlatFile,
        provenance: data.provenance,
        lastReceivedDate: new Date(),
        supersededCount: {
          increment: 1
        }
      }
    });
    // The superseding upload may not regenerate these (e.g. a flat file replacing a JSON
    // list), so they are removed to stop the old PDF/Excel being served or emailed.
    await deleteDerivedFiles(existing.artefactId);
    return { artefactId: existing.artefactId, isUpdate: true };
  }

  // Create new artefact
  const artefact = await prisma.artefact.create({
    data: {
      artefactId: data.artefactId,
      type: data.type,
      locationId: data.locationId,
      listTypeId: data.listTypeId,
      contentDate: data.contentDate,
      sensitivity: data.sensitivity,
      language: data.language,
      displayFrom: data.displayFrom,
      displayTo: data.displayTo,
      lastReceivedDate: data.lastReceivedDate ?? new Date(),
      isFlatFile: data.isFlatFile,
      provenance: data.provenance
    }
  });
  return { artefactId: artefact.artefactId, isUpdate: false };
}

/**
 * Public lookup of a single artefact. Artefacts whose list type is hidden resolve to null,
 * so every public page and download built on this returns 404 for them.
 */
export async function getArtefactById(artefactId: string): Promise<ArtefactWithListType | null> {
  const artefact = await prisma.artefact.findFirst({
    where: { artefactId, listType: { isHidden: false } },
    select: {
      artefactId: true,
      type: true,
      locationId: true,
      listTypeId: true,
      listType: { select: { name: true } },
      contentDate: true,
      sensitivity: true,
      language: true,
      displayFrom: true,
      displayTo: true,
      lastReceivedDate: true,
      isFlatFile: true,
      provenance: true,
      supersededCount: true
    }
  });
  if (!artefact) return null;
  const { listType, ...rest } = artefact;
  return { ...rest, listTypeName: listType?.name };
}

export async function isListTypeHidden(listTypeId: number): Promise<boolean> {
  const listType = await prisma.listType.findUnique({
    where: { id: listTypeId },
    select: { isHidden: true }
  });
  return listType?.isHidden === true;
}

export async function getArtefactsByLocation(locationId: string): Promise<Artefact[]> {
  return prisma.artefact.findMany({
    where: {
      locationId
    },
    orderBy: {
      contentDate: "desc"
    },
    select: {
      artefactId: true,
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
      provenance: true
    }
  });
}

export async function getArtefactsByIds(artefactIds: string[]): Promise<Artefact[]> {
  return prisma.artefact.findMany({
    where: {
      artefactId: {
        in: artefactIds
      }
    },
    select: {
      artefactId: true,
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
      sourceArtefactId: true
    }
  });
}

export async function deleteArtefacts(artefactIds: string[]): Promise<void> {
  const artefacts = await prisma.artefact.findMany({
    where: { artefactId: { in: artefactIds } },
    select: { artefactId: true, sourceArtefactId: true }
  });

  for (const artefact of artefacts) {
    const blobDeletion = deleteArtefactBlobs(artefact.artefactId, artefact.sourceArtefactId).catch((error) => {
      console.error(describeError(error));
    });
    trackBackgroundTask(blobDeletion, `deleteArtefactBlobs artefactId=${artefact.artefactId}`);
  }

  await prisma.artefact.deleteMany({
    where: {
      artefactId: {
        in: artefactIds
      }
    }
  });
}

export async function deleteArtefactBlobs(artefactId: string, sourceArtefactId: string | null): Promise<void> {
  // New blobs are stored under the bare artefactId; older ones had the source file extension appended.
  const legacyExtension = (sourceArtefactId && path.extname(sourceArtefactId)) || ".pdf";
  const targets = [
    { name: artefactId, container: CONTAINER.ARTEFACT },
    { name: `${artefactId}${legacyExtension}`, container: CONTAINER.ARTEFACT },
    { name: `${artefactId}.pdf`, container: CONTAINER.PUBLICATIONS },
    { name: `${artefactId}.xlsx`, container: CONTAINER.PUBLICATIONS }
  ];

  const results = await Promise.allSettled(targets.map((target) => deleteBlob(target.name, target.container)));
  const failures = results.flatMap((result, index) =>
    result.status === "rejected" ? [`${targets[index].container}/${targets[index].name} (${describeError(result.reason)})`] : []
  );

  if (failures.length > 0) {
    throw new Error(`Failed to delete blobs for artefact ${artefactId}: ${failures.join(", ")}`);
  }
}

export async function deleteArtefactsByLocationId(locationId: string): Promise<number> {
  const artefacts = await getArtefactsByLocation(locationId);
  if (artefacts.length === 0) {
    return 0;
  }

  await deleteArtefacts(artefacts.map((artefact) => artefact.artefactId));
  return artefacts.length;
}

export async function updateSourceArtefactId(artefactId: string, sourceArtefactId: string | null): Promise<void> {
  await prisma.artefact.update({
    where: { artefactId },
    data: { sourceArtefactId }
  });
}

export async function getArtefactSummariesByLocation(locationId: string): Promise<ArtefactSummary[]> {
  const artefacts = await prisma.artefact.findMany({
    where: {
      locationId
    },
    orderBy: {
      displayFrom: "desc"
    },
    select: {
      artefactId: true,
      displayFrom: true,
      displayTo: true,
      isFlatFile: true,
      listType: {
        select: {
          friendlyName: true
        }
      }
    }
  });

  return artefacts.map((artefact) => ({
    artefactId: artefact.artefactId,
    listType: artefact.listType?.friendlyName || "Unknown",
    displayFrom: artefact.displayFrom?.toISOString() ?? null,
    displayTo: artefact.displayTo?.toISOString() ?? null,
    isFlatFile: artefact.isFlatFile
  }));
}

export async function getArtefactMetadata(artefactId: string): Promise<ArtefactMetadata | null> {
  const artefact = await prisma.artefact.findUnique({
    where: {
      artefactId
    },
    select: {
      artefactId: true,
      locationId: true,
      listTypeId: true,
      contentDate: true,
      sensitivity: true,
      language: true,
      displayFrom: true,
      displayTo: true,
      isFlatFile: true,
      provenance: true,
      sourceArtefactId: true,
      listType: {
        select: {
          friendlyName: true
        }
      }
    }
  });

  if (!artefact) {
    return null;
  }

  const numericLocationId = Number.parseInt(artefact.locationId, 10);
  const location = Number.isNaN(numericLocationId) ? undefined : await getLocationById(numericLocationId);

  return {
    artefactId: artefact.artefactId,
    locationId: artefact.locationId,
    locationName: location?.name || "Unknown",
    publicationType: describePublicationType(artefact),
    listType: artefact.listType?.friendlyName || "Unknown",
    provenance: PROVENANCE_LABELS[artefact.provenance] || artefact.provenance,
    language: artefact.language,
    sensitivity: artefact.sensitivity,
    contentDate: artefact.contentDate.toISOString(),
    displayFrom: artefact.displayFrom?.toISOString() ?? null,
    displayTo: artefact.displayTo?.toISOString() ?? null
  };
}

export async function getArtefactType(artefactId: string): Promise<"json" | "flat-file" | null> {
  const artefact = await prisma.artefact.findUnique({
    where: {
      artefactId
    },
    select: {
      isFlatFile: true
    }
  });

  if (!artefact) {
    return null;
  }

  return artefact.isFlatFile ? "flat-file" : "json";
}

export async function getLocationsWithPublicationCount(): Promise<LocationWithPublicationCount[]> {
  const result = await prisma.$queryRaw<Array<{ location_id: number; location_name: string; publication_count: bigint }>>`
    SELECT
      l.location_id,
      l.name as location_name,
      COUNT(a.artefact_id) as publication_count
    FROM location l
    LEFT JOIN artefact a ON CAST(l.location_id AS VARCHAR) = a.location_id
    GROUP BY l.location_id, l.name
    HAVING COUNT(a.artefact_id) > 0
    ORDER BY l.name ASC
  `;

  return result.map((row: { location_id: number; location_name: string; publication_count: bigint }) => ({
    locationId: String(row.location_id),
    locationName: row.location_name,
    publicationCount: Number(row.publication_count)
  }));
}

export async function getArtefactListTypeId(artefactId: string): Promise<number | null> {
  const artefact = await prisma.artefact.findUnique({
    where: {
      artefactId
    },
    select: {
      listTypeId: true
    }
  });

  return artefact?.listTypeId ?? null;
}

export async function findArtefactPushFields(artefactId: string): Promise<{ type: string; sourceArtefactId: string | null } | null> {
  return prisma.artefact.findUnique({
    where: { artefactId },
    select: { type: true, sourceArtefactId: true }
  });
}

export async function getLatestSjpArtefacts(): Promise<Artefact[]> {
  const artefacts = await prisma.artefact.findMany({
    where: {
      listType: { name: { in: SJP_LIST_TYPE_NAMES } }
    },
    orderBy: { lastReceivedDate: "desc" },
    take: 10
  });

  return artefacts.map(
    (artefact: (typeof artefacts)[number]): Artefact => ({
      artefactId: artefact.artefactId,
      type: artefact.type,
      locationId: artefact.locationId,
      listTypeId: artefact.listTypeId,
      contentDate: artefact.contentDate,
      sensitivity: artefact.sensitivity,
      language: artefact.language,
      displayFrom: artefact.displayFrom,
      displayTo: artefact.displayTo,
      lastReceivedDate: artefact.lastReceivedDate,
      isFlatFile: artefact.isFlatFile,
      provenance: artefact.provenance
    })
  );
}

async function deleteDerivedFiles(artefactId: string): Promise<void> {
  await Promise.all([
    deleteBlob(`${artefactId}.pdf`, CONTAINER.PUBLICATIONS).catch((error) => {
      console.error(`Failed to delete PDF blob for artefact ${artefactId}:`, error);
    }),
    deleteBlob(`${artefactId}.xlsx`, CONTAINER.PUBLICATIONS).catch((error) => {
      console.error(`Failed to delete Excel blob for artefact ${artefactId}:`, error);
    })
  ]);
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Non-strategic Excel uploads are stored as converted JSON, so the original .xlsx file name kept in
// source_artefact_id is the only record of the upload format. /manual-upload never accepts .xlsx.
function describePublicationType(artefact: { isFlatFile: boolean; provenance: string; sourceArtefactId: string | null }): string {
  if (artefact.isFlatFile) {
    return PUBLICATION_TYPE_LABELS.flatFile;
  }
  if (artefact.provenance === Provenance.MANUAL_UPLOAD && EXCEL_FILE_NAME.test(artefact.sourceArtefactId ?? "")) {
    return PUBLICATION_TYPE_LABELS.excel;
  }
  return PUBLICATION_TYPE_LABELS.json;
}
