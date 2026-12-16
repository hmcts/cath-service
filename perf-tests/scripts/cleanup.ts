import { readFile } from "node:fs/promises";
import { RUN_FILE, TEST_SUPPORT_API_URL } from "./run-config.js";
import { testSupportClient } from "./test-support-client.js";

const [{ runId }] = JSON.parse(await readFile(RUN_FILE, "utf-8")) as [{ runId: string }];

// Removes the run's artefacts and their blobs, subscriptions, users and locations
const result = await testSupportClient(TEST_SUPPORT_API_URL)("DELETE", "/cleanup", { prefix: runId });
console.log(JSON.stringify(result, null, 2));
