import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALPHABETICAL_FILTERS_FEEDER, EMPTY_LOCATIONS_FEEDER, PUBLIC_ARTEFACTS_FEEDER, RUN_FEEDER } from "../src/feeder-files.js";

export const RESOURCES_FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), "../resources");
// The JSON feeder the simulation reads: one record holding the run id and the perf locations seeded for it
export const RUN_FILE = path.join(RESOURCES_FOLDER, RUN_FEEDER);
// Feeders the page simulations read, written by prepare-run (filters) and prepare-public (publications)
export const ALPHABETICAL_FILTERS_FILE = path.join(RESOURCES_FOLDER, ALPHABETICAL_FILTERS_FEEDER);
export const PUBLIC_ARTEFACTS_FILE = path.join(RESOURCES_FOLDER, PUBLIC_ARTEFACTS_FEEDER);
export const EMPTY_LOCATIONS_FILE = path.join(RESOURCES_FOLDER, EMPTY_LOCATIONS_FEEDER);
// On perftest, the pipeline's release-scoped API rather than the Flux cath-api the load goes to, so setup traffic stays off the pods being measured
export const TEST_SUPPORT_API_URL = process.env.TEST_SUPPORT_API_URL ?? "http://localhost:3001";
