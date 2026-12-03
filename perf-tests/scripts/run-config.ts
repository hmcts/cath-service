import path from "node:path";
import { fileURLToPath } from "node:url";

export const RESOURCES_FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), "../resources");
// The JSON feeder the simulation reads: one record holding the run id and the perf locations seeded for it
export const RUN_FILE = path.join(RESOURCES_FOLDER, "generated/run.json");
// On perftest, the pipeline's release-scoped API rather than the Flux cath-api the load goes to, so setup traffic stays off the pods being measured
export const TEST_SUPPORT_API_URL = process.env.TEST_SUPPORT_API_URL ?? "http://localhost:3001";
