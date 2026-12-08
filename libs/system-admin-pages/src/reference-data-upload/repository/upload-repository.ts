import { type LocationWrite, parseLocationType, writeLocation } from "@hmcts/location";
import { type Prisma, prisma } from "@hmcts/postgres-prisma";
import type { ParsedLocationData } from "../model.js";

export async function upsertLocations(data: ParsedLocationData[]): Promise<void> {
  const mergedData = mergeByLocationId(data);
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    for (const row of mergedData) {
      const write = await toLocationWrite(tx, row);
      // Each location is several dependent statements on the transaction's single connection, so rows are written one at a time
      await writeLocation(tx, write); // NOSONAR
    }
  });
}

function mergeByLocationId(data: ParsedLocationData[]): ParsedLocationData[] {
  const merged = new Map<number, ParsedLocationData>();
  for (const row of data) {
    const existing = merged.get(row.locationId);
    if (existing) {
      existing.locationReferences = [...existing.locationReferences, ...row.locationReferences];
      existing.subJurisdictionNames = [...new Set([...existing.subJurisdictionNames, ...row.subJurisdictionNames])];
      existing.regionNames = [...new Set([...existing.regionNames, ...row.regionNames])];
    } else {
      merged.set(row.locationId, { ...row, locationReferences: [...row.locationReferences] });
    }
  }
  return [...merged.values()];
}

async function toLocationWrite(tx: Prisma.TransactionClient, row: ParsedLocationData): Promise<LocationWrite> {
  const subJurisdictions = await tx.subJurisdiction.findMany({
    where: { name: { in: row.subJurisdictionNames } },
    select: { subJurisdictionId: true }
  });
  const regions = await tx.region.findMany({
    where: { name: { in: row.regionNames } },
    select: { regionId: true }
  });

  return {
    locationId: row.locationId,
    name: row.locationName,
    welshName: row.welshLocationName,
    email: row.email || null,
    contactNo: row.contactNo || null,
    // As OG CaTH does, the location's type is the type of its first provenance reference. A row with
    // no usable type leaves the stored one, such as a migrated value, in place
    locationType: parseLocationType(row.locationReferences[0]?.provenanceLocationType) ?? undefined,
    regionIds: regions.map((region: { regionId: number }) => region.regionId),
    subJurisdictionIds: subJurisdictions.map((subJurisdiction: { subJurisdictionId: number }) => subJurisdiction.subJurisdictionId),
    references: row.locationReferences
  };
}
