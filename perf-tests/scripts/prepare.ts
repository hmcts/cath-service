import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { PAYLOAD_SHAPES } from "../src/payload-shapes.js";
import { writePayloads } from "./generate-payloads.js";
import { RESOURCES_FOLDER, RUN_FILE, TEST_SUPPORT_API_URL } from "./run-config.js";
import { newRunId, seedRun } from "./seed.js";
import { testSupportClient } from "./test-support-client.js";

const { values } = parseArgs({
  options: {
    locations: { type: "string", default: "50" },
    "subscribers-per-location": { type: "string", default: "2" }
  }
});

console.log("Generating payloads...");
await writePayloads(PAYLOAD_SHAPES, RESOURCES_FOLDER);

const runId = newRunId();
console.log(`Seeding run ${runId} at ${TEST_SUPPORT_API_URL}...`);
const locationIds = await seedRun(testSupportClient(TEST_SUPPORT_API_URL), runId, {
  locations: positiveInteger(values.locations, "--locations"),
  subscribersPerLocation: positiveInteger(values["subscribers-per-location"], "--subscribers-per-location")
});

await mkdir(path.dirname(RUN_FILE), { recursive: true });
// Epoch millis rather than an ISO string, so the simulation never parses a Date (see toIsoString in publication-request.ts)
await writeFile(RUN_FILE, JSON.stringify([{ runId, runStartedAtMs: Date.now(), locationIds: locationIds.join(",") }], null, 2));
console.log(`Seeded ${locationIds.length} locations. Remove them afterwards with: yarn workspace perf-tests cleanup`);

function positiveInteger(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer, got '${value}'`);
  }
  return parsed;
}
