import { prisma } from "@hmcts/postgres-prisma";

// Loaded once per run. List types are keyed by their stable name, never by the per-environment numeric ID;
// hidden list types are included (Decision 8c), soft-deleted ones are not
export async function loadReferenceData(): Promise<ReferenceData> {
  const [locations, listTypes] = await Promise.all([
    prisma.location.findMany({ select: { locationId: true } }),
    prisma.listType.findMany({ where: { deletedAt: null }, select: { id: true, name: true } })
  ]);

  return {
    locationIds: new Set(locations.map(({ locationId }) => locationId)),
    listTypeIdByName: new Map(listTypes.map(({ id, name }) => [name, id]))
  };
}

export interface ReferenceData {
  locationIds: Set<number>;
  listTypeIdByName: Map<string, number>;
}
