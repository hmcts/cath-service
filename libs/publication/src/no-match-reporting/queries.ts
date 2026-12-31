import { prisma } from "@hmcts/postgres-prisma";
import { NO_MATCH_PREFIX } from "../no-match-location.js";

export async function findNoMatchArtefacts(): Promise<NoMatchArtefact[]> {
  return await prisma.artefact.findMany({
    where: { locationId: { startsWith: NO_MATCH_PREFIX } },
    select: { artefactId: true, provenance: true, locationId: true },
    orderBy: { lastReceivedDate: "asc" }
  });
}

export interface NoMatchArtefact {
  artefactId: string;
  provenance: string;
  locationId: string;
}
