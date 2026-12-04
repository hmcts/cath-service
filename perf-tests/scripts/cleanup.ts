import { readFile } from "node:fs/promises";
import { RUN_FILE, TEST_SUPPORT_API_URL } from "./run-config.js";
import { testSupportClient } from "./test-support-client.js";

const [{ runId }] = JSON.parse(await readFile(RUN_FILE, "utf-8")) as [{ runId: string }];

// Removes the run's artefacts, subscriptions, users and locations; blobs written to storage are left behind
const result = await testSupportClient(TEST_SUPPORT_API_URL)("DELETE", "/cleanup", { prefix: runId });
console.log(JSON.stringify(result, null, 2));
