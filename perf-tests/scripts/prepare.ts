import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { PAYLOAD_SHAPES } from "../src/payload-shapes.js";
import { positiveInteger } from "./cli-options.js";
import { writePayloads } from "./generate-payloads.js";
import { alphabeticalFilterRecord, parseNameList, resolveReferenceFilters } from "./reference-filters.js";
import { ALPHABETICAL_FILTERS_FILE, RESOURCES_FOLDER, RUN_FILE, TEST_SUPPORT_API_URL } from "./run-config.js";
import { newRunId, seedRun } from "./seed.js";
import { testSupportClient } from "./test-support-client.js";

const { values } = parseArgs({
  options: {
    locations: { type: "string", default: "50" },
    "subscribers-per-location": { type: "string", default: "2" },
    jurisdiction: { type: "string", default: "Civil" },
    region: { type: "string", default: "North West" },
    "sub-jurisdiction": { type: "string", default: "Civil Court,Family Court" }
  }
});

const api = testSupportClient(TEST_SUPPORT_API_URL);

// Resolved first, so a mistyped name fails before the payloads are generated
const filters = await resolveReferenceFilters(api, {
  jurisdiction: values.jurisdiction,
  region: values.region,
  subJurisdictions: parseNameList(values["sub-jurisdiction"], "--sub-jurisdiction")
});

console.log("Generating payloads...");
await writePayloads(PAYLOAD_SHAPES, RESOURCES_FOLDER);

const runId = newRunId();
console.log(`Seeding run ${runId} at ${TEST_SUPPORT_API_URL}...`);
const locationIds = await seedRun(api, runId, {
  locations: positiveInteger(values.locations, "--locations"),
  subscribersPerLocation: positiveInteger(values["subscribers-per-location"], "--subscribers-per-location"),
  regionId: filters.regionId,
  subJurisdictionIds: filters.subJurisdictionIds
});

await mkdir(path.dirname(RUN_FILE), { recursive: true });
// Epoch millis rather than an ISO string, so the simulation never parses a Date (see toIsoString in publication-request.ts)
await writeFile(RUN_FILE, JSON.stringify([{ runId, runStartedAtMs: Date.now(), locationIds: locationIds.join(",") }], null, 2));
await writeFile(ALPHABETICAL_FILTERS_FILE, JSON.stringify([alphabeticalFilterRecord(filters)], null, 2));
console.log(`Seeded ${locationIds.length} locations. Remove them afterwards with: yarn workspace perf-tests cleanup`);
