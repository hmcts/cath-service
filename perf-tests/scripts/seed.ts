import type { TestSupportClient } from "./test-support-client.js";

// One reference per provenance the payload shapes publish with. provenanceLocationId defaults to the new location's id,
// so x-court-id is the CaTH location id whichever provenance a request uses.
const PROVENANCES = ["SNL", "PDDA", "COMMON_PLATFORM"];

// Every name and address starts with the run id, so DELETE /test-support/cleanup with it as the prefix removes the lot
export async function seedRun(api: TestSupportClient, runId: string, options: SeedOptions): Promise<string[]> {
  const locationIds: string[] = [];

  for (let location = 1; location <= options.locations; location++) {
    const created = await api<{ locationId: number }>("POST", "/locations", {
      name: `${runId}Court ${location}`,
      welshName: `${runId}Llys ${location}`,
      locationReferences: PROVENANCES.map((provenance) => ({ provenance })),
      // Attached so the alphabetical-search filters always match the run's courts, even where no other locations exist
      regionIds: [options.regionId],
      subJurisdictionIds: options.subJurisdictionIds
    });
    const locationId = String(created.locationId);
    locationIds.push(locationId);

    await Promise.all(
      Array.from({ length: options.subscribersPerLocation }, (_, index) => seedSubscriber(api, `${runId}${location}-${index + 1}`, locationId))
    );
  }

  return locationIds;
}

export function newRunId(now = Date.now()): string {
  return `PERF_${now}_`;
}

async function seedSubscriber(api: TestSupportClient, name: string, locationId: string): Promise<void> {
  // A distinct address per subscriber keeps each one under the per-recipient email rate limit
  const user = await api<{ userId: string }>("POST", "/users", {
    email: `${name}@example.com`,
    firstName: "Perf",
    surname: name,
    userProvenance: "CFT_IDAM",
    userProvenanceId: name,
    role: "VERIFIED"
  });

  await api("POST", "/subscriptions", { userId: user.userId, searchType: "LOCATION_ID", searchValue: locationId });
}

export interface SeedOptions {
  locations: number;
  subscribersPerLocation: number;
  regionId: number;
  subJurisdictionIds: number[];
}
