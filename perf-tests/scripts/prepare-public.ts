import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { selectShapes } from "../src/payload-shapes.js";
import { positiveInteger } from "./cli-options.js";
import { publisher, publishFixtures, splitLocations } from "./publish-fixtures.js";
import { fetchPublisherToken } from "./publisher-token.js";
import { EMPTY_LOCATIONS_FILE, PUBLIC_ARTEFACTS_FILE, RESOURCES_FOLDER, RUN_FILE, TEST_SUPPORT_API_URL } from "./run-config.js";

// The smallest civil-and-family shape: the page simulations measure rendering a typical list, not ingesting a large one
const FIXTURE_SHAPE_NAME = "civil-and-family-2-cases";

const { values } = parseArgs({
  options: {
    "empty-locations": { type: "string", default: "2" }
  }
});

const [run] = JSON.parse(await readFile(RUN_FILE, "utf-8")) as [{ runId: string; runStartedAtMs: number; locationIds: string }];
const { published, empty } = splitLocations(run.locationIds.split(","), positiveInteger(values["empty-locations"], "--empty-locations"));

const [shape] = selectShapes(FIXTURE_SHAPE_NAME);
const body = await readFile(path.join(RESOURCES_FOLDER, shape.file), "utf-8");

console.log(`Publishing ${published.length} ${shape.listType} artefacts for run ${run.runId} at ${TEST_SUPPORT_API_URL}...`);
const token = await fetchPublisherToken();
const artefacts = await publishFixtures(publisher(TEST_SUPPORT_API_URL, token), run, published, shape, body);

await writeFile(PUBLIC_ARTEFACTS_FILE, JSON.stringify(artefacts, null, 2));
await writeFile(
  EMPTY_LOCATIONS_FILE,
  JSON.stringify(
    empty.map((locationId) => ({ locationId })),
    null,
    2
  )
);
console.log(`Published ${artefacts.length} artefacts; left ${empty.length} courts without publications. Run the page simulations today.`);
