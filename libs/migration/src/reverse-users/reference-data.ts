import { prisma } from "@hmcts/postgres-prisma";

// Loaded once per run. Location names go on OG CaTH subscriptions. List type names include soft-deleted rows, because
// an AI CaTH user can still hold the ID of a list type removed since; the name decides whether OG CaTH has it.
export async function loadReverseReferenceData(): Promise<ReverseReferenceData> {
  const [locations, listTypes] = await Promise.all([
    prisma.location.findMany({ select: { locationId: true, name: true } }),
    prisma.listType.findMany({ select: { id: true, name: true } })
  ]);

  return {
    locationNameById: new Map(locations.map(({ locationId, name }) => [locationId, name])),
    listTypeNameById: new Map(listTypes.map(({ id, name }) => [id, name]))
  };
}

export interface ReverseReferenceData {
  locationNameById: Map<number, string>;
  listTypeNameById: Map<number, string>;
}
