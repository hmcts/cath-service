import { prisma } from "@hmcts/postgres-prisma";

// Loaded once per run. List types are keyed by their stable name, never by the per-environment numeric ID;
// hidden list types are included, soft-deleted ones are not
export async function loadPublicationReferenceData(): Promise<PublicationReferenceData> {
  const [locations, listTypes] = await Promise.all([
    prisma.location.findMany({ select: { locationId: true } }),
    prisma.listType.findMany({ where: { deletedAt: null }, select: { id: true, name: true, friendlyName: true } })
  ]);

  return {
    locationIds: new Set(locations.map(({ locationId }) => locationId)),
    listTypeIdByName: new Map(listTypes.map(({ id, name }) => [name, id])),
    listTypes
  };
}

export interface PublicationReferenceData {
  locationIds: Set<number>;
  listTypeIdByName: Map<string, number>;
  // In the shape the list type JSON validator looks a schema up by
  listTypes: { id: number; name: string; friendlyName: string | null }[];
}
