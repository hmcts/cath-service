import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPropertiesVolumeSecrets } from "@hmcts-cft/cloud-native-platform";
import { baselineContainer, latestBaseline, pullBaseline, runsContainer } from "../baseline-store.js";
import { loadEnvironment } from "../environments.js";
import { type FixRecord, mergeFixRecord } from "../fix-pr.js";
import { createApp } from "./app.js";
import { createBaselineCache } from "./baseline.js";
import { dispatchFix, FIX_WORKFLOW_URL, FixNotSetUp } from "./fix-dispatch.js";
import { createRunner } from "./runs.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8090);
const REPO_DIR = path.resolve(__dirname, "../../..");
// The GitHub App the "Create draft pull request" button starts the fix workflow as, in the app's vault
const FIX_APP_ID_SECRET = "ui-baseline-fix-github-app-id";
const FIX_APP_KEY_SECRET = "ui-baseline-fix-github-app-private-key";

// In the pod, secrets mounted from the environment's vault become environment variables, as in
// CaTH's apps. A local run needs none: a check reads what it needs from the vault itself
// (environments.ts), as whoever is signed in to the Azure CLI.
if (process.env.NODE_ENV === "production") await getPropertiesVolumeSecrets({ chartPath: path.join(__dirname, "../helm/values.yaml") });

const environmentName = process.env.UI_BASELINE_ENV ?? "aat";
const environment = await loadEnvironment(environmentName);
const dataDir = process.env.UI_BASELINE_DATA_DIR ?? path.join(tmpdir(), "ui-baseline");
await mkdir(dataDir, { recursive: true });

const baseline = createBaselineCache({
  root: path.join(dataDir, "baselines"),
  store: baselineContainer(environment),
  latest: latestBaseline,
  pull: (dir, id) => pullBaseline(environment, dir, id)
});
// Where the hosted check keeps its runs, and the fix workflow records what it did for each
const runsStore = runsContainer(environment);
const runner = createRunner({
  dataDir,
  repoDir: REPO_DIR,
  environment: environmentName,
  commit: process.env.GIT_COMMIT ?? "unknown",
  store: runsStore,
  baseline: (id) => baseline.ensure(id)
});
// What the fix workflow, and the button that starts it, recorded for a run
const readFixRecord = async (runId: string): Promise<FixRecord | null> => {
  const stored = await runsStore.download(`fixes/${runId}.json`);
  return stored ? (JSON.parse(stored.toString("utf-8")) as FixRecord) : null;
};

const app = createApp({
  environment: environmentName,
  runner,
  dataDir,
  baselineStatus: () => baseline.status(),
  fixes: readFixRecord,
  startFix: async (runId, listType, findings) => {
    const [id, privateKey] = await Promise.all([FIX_APP_ID_SECRET, FIX_APP_KEY_SECRET].map((name) => environment.secret(environment.cath, name)));
    if (!id || !privateKey) throw new FixNotSetUp([...(id ? [] : [FIX_APP_ID_SECRET]), ...(privateKey ? [] : [FIX_APP_KEY_SECRET])]);
    await dispatchFix({ id, privateKey }, runId, listType, findings);
    // The workflow has started by now, so not recording it only means the page offers to start it again
    const at = new Date().toISOString();
    await readFixRecord(runId)
      .then((existing) => {
        const record = mergeFixRecord(
          existing,
          runId,
          { [listType]: { outcome: "requested", workflowUrl: FIX_WORKFLOW_URL, at, ...(findings.length ? { findings } : {}) } },
          at
        );
        return runsStore.upload(`fixes/${runId}.json`, Buffer.from(`${JSON.stringify(record, null, 2)}\n`), "application/json");
      })
      .catch((error: Error) => console.error(`[ui-baseline] started the fix of ${listType} for run ${runId}, but could not record it: ${error.message}`));
  }
});
app.listen(PORT, () => console.log(`[ui-baseline] checking CaTH in ${environmentName} on port ${PORT}`));

// A redeploy starts the new pod, then stops this one: it finishes the run it has going (within the
// chart's terminationGracePeriodSeconds), starts no other, and hands the runs queued here to the new
// pod, which shows the run going here until it ends
process.once("SIGTERM", () => {
  console.log("[ui-baseline] stopping: finishing the run going, handing the queued ones to the next pod");
  void runner.drain().finally(() => process.exit(0));
});

// Loaded once the pod is listening, so a long history does not hold up its start: the list of runs
// fills in as they load
runner.restore().catch((error: Error) => console.error(`[ui-baseline] could not load earlier runs: ${error.message}`));

// Fetched now so the first check does not wait for it, and let go at once: holding it would keep it
// on the pod's disk however many newer baselines replaced it
baseline
  .ensure()
  .then((fetched) => fetched.release())
  .catch((error: Error) => console.error(`[ui-baseline] could not fetch the baseline: ${error.message}`));
