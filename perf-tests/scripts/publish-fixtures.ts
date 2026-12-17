import { PUBLICATION_PATH, publicationHeaders, publicationSlot } from "../src/publication-request.js";

// The last emptyCount courts get no publication, so summary-of-publications can measure its empty state too
export function splitLocations(locationIds: readonly string[], emptyCount: number): LocationSplit {
  if (emptyCount >= locationIds.length) {
    throw new Error(`--empty-locations (${emptyCount}) must be fewer than the run's ${locationIds.length} locations, so some courts get a publication`);
  }

  const splitAt = locationIds.length - emptyCount;
  return { published: locationIds.slice(0, splitAt), empty: locationIds.slice(splitAt) };
}

// One publication per court, all for the run's first content date, so every one is on display during the run
export async function publishFixtures(
  publish: Publish,
  run: RunRecord,
  locationIds: readonly string[],
  shape: FixtureShape,
  body: string
): Promise<PublicArtefact[]> {
  const artefacts: PublicArtefact[] = [];

  for (const [index, locationId] of locationIds.entries()) {
    const slot = publicationSlot(index, locationIds, run.runStartedAtMs);
    const artefactId = await publish(publicationHeaders(shape, slot, `${run.runId}public-${index}`), body);
    artefacts.push({ artefactId, locationId });
  }

  return artefacts;
}

export function publisher(apiUrl: string, token: string): Publish {
  return async (headers, body) => {
    const response = await fetch(`${apiUrl}${PUBLICATION_PATH}`, {
      method: "POST",
      headers: { ...headers, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body
    });

    if (response.status !== 201) {
      throw new Error(`POST ${PUBLICATION_PATH} for court ${headers["x-court-id"]} failed: ${response.status} ${await response.text()}`);
    }

    const { artefactId } = (await response.json()) as { artefactId?: string };
    if (!artefactId) {
      throw new Error(`POST ${PUBLICATION_PATH} for court ${headers["x-court-id"]} returned no artefactId`);
    }
    return artefactId;
  };
}

export type Publish = (headers: Record<string, string>, body: string) => Promise<string>;

export interface LocationSplit {
  published: string[];
  empty: string[];
}

export interface RunRecord {
  runId: string;
  runStartedAtMs: number;
}

export interface FixtureShape {
  listType: string;
  provenance: string;
}

export interface PublicArtefact {
  artefactId: string;
  locationId: string;
}
