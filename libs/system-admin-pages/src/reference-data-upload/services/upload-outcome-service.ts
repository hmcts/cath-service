import { prisma } from "@hmcts/postgres-prisma";
import type { ParsedLocationData } from "../model.js";

export async function classifyUploadRows(data: ParsedLocationData[]): Promise<UploadOutcome> {
  const locationIds = [...new Set(data.map((row) => row.locationId))];

  if (locationIds.length === 0) {
    return { newCount: 0, overwriteCount: 0, existingNames: {} };
  }

  const existingLocations = await prisma.location.findMany({
    where: { locationId: { in: locationIds } },
    select: { locationId: true, name: true }
  });

  const existingNames = Object.fromEntries(existingLocations.map((location) => [location.locationId, location.name]));

  return {
    newCount: locationIds.length - existingLocations.length,
    overwriteCount: existingLocations.length,
    existingNames
  };
}

export interface UploadOutcome {
  newCount: number;
  overwriteCount: number;
  existingNames: Record<number, string>;
}
