import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { pullBaseline, runsContainer } from "./baseline-store.js";
import { confinedPath, FINDING_ID, FIX_TARGET, matching, RUN_ID } from "./cli-input.js";
import { loadEnvironment } from "./environments.js";
import { buildFixPr, checkVerdicts, type FixRecord, mergeFixRecord, type TargetOutcome, verdictCounts } from "./fix-pr.js";
import {
  type FixTarget,
  fixGroups,
  fixTargets,
  loadCatalogue,
  onlyFindings,
  pageLabel,
  readCompared,
  SHARED_TARGET,
  selectTargets,
  targetsInMarker
} from "./fix-targets.js";
import { renderSideBySide, sideBySidePair } from "./side-by-side.js";
import { systemCommand } from "./system-command.js";

// The steps of the ui-baseline-fix workflow (.github/workflows/ui-baseline-fix.yml) that are not
// Claude's, so what decides a pull request is tested code rather than shell:
//   fix.ts fetch    --run <id> --dir <dir> [--env aat]   the run's results and the baseline it compared against
//   fix.ts plan     --dir <dir> [--targets A,B] [--findings f-1,f-2] [--together] [--open-prs <file>]
//                   which pull requests to make, and each one's findings, captures and evidence
//   fix.ts pr       --group <dir> --run-url <url> --workflow-run-id <id> --workflow-url <url> --base <branch>
//                   [--evidence-url <url>] [--shared-pr <n>] --out <file>   the pull request's title and body
//   fix.ts record   --run <id> --outcomes <file> [--env aat]   stores each target's outcome for the report (fixes/<id>.json)
const execFileAsync = promisify(execFile);
const RUNS_PREFIX = "runs/";
// Kept apart from runs/, where every .json is read as a run record (src/runs.ts)
const FIXES_PREFIX = "fixes/";

const { positionals, values: args } = parseArgs({
  allowPositionals: true,
  options: {
    env: { type: "string", default: "aat" },
    run: { type: "string" },
    dir: { type: "string" },
    group: { type: "string" },
    targets: { type: "string", default: "" },
    findings: { type: "string", default: "" },
    together: { type: "boolean", default: false },
    "open-prs": { type: "string" },
    "run-url": { type: "string" },
    "workflow-run-id": { type: "string" },
    "workflow-url": { type: "string" },
    base: { type: "string" },
    "evidence-url": { type: "string" },
    "shared-pr": { type: "string" },
    outcomes: { type: "string" },
    out: { type: "string" }
  }
});

const [command] = positionals;
try {
  if (command === "fetch") await fetchRun();
  else if (command === "plan") await plan();
  else if (command === "pr") await pullRequest();
  else if (command === "record") await record();
  else throw new Error("usage: fix.ts fetch|plan|pr|record (see the comment at the top of fix.ts)");
} catch (error) {
  console.error(`[ui-baseline fix] ${(error as Error).message}`);
  process.exit(1);
}

async function fetchRun() {
  const runId = matching(required("run"), RUN_ID, "--run");
  const dir = confinedPath(required("dir"), "--dir");
  const environment = await loadEnvironment(args.env);
  const store = runsContainer(environment);
  const stored = await store.download(`${RUNS_PREFIX}${runId}.json`);
  if (!stored) throw new Error(`no run ${runId} in ${store.name}`);
  const run = JSON.parse(stored.toString("utf-8")) as { kind: string; status: string; baselineId?: string };
  if (run.kind !== "check") throw new Error(`run ${runId} compared a publication's files, not CaTH's pages: there is nothing for a fix to change`);
  if (run.status !== "finished") throw new Error(`run ${runId} is ${run.status}, not finished`);
  if (!run.baselineId) throw new Error(`run ${runId} does not say which baseline it compared against`);

  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "run"), { recursive: true });
  const archive = path.join(dir, "run.tar.gz");
  await store.downloadToFile(`${RUNS_PREFIX}${runId}.tar.gz`, archive);
  await execFileAsync(systemCommand("tar"), ["-xzf", archive, "-C", path.join(dir, "run")]);
  await rm(archive);
  await pullBaseline(environment, path.join(dir, "baseline"), run.baselineId);
  await writeFile(path.join(dir, "run.json"), `${JSON.stringify({ ...run, id: runId }, null, 2)}\n`);
  console.log(`fetched run ${runId} and baseline ${run.baselineId} into ${dir}`);
}

async function plan() {
  const dir = confinedPath(required("dir"), "--dir");
  const { id: runId } = JSON.parse(await readFile(path.join(dir, "run.json"), "utf-8")) as { id: string };
  const asked = args.targets
    .split(",")
    .map((target) => target.trim())
    .filter(Boolean)
    .map((target) => matching(target, FIX_TARGET, "--targets"));
  const compared = await readCompared(path.join(dir, "run/check"));
  const all = fixTargets(compared, await loadCatalogue());
  const chosen = onlyFindings(
    selectTargets(all, asked),
    args.findings
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .map((id) => matching(id, FINDING_ID, "--findings"))
  );

  // A target an open fix already covers is left out, so two pull requests never fix the same one
  const openPrs = args["open-prs"] ? (JSON.parse(await readFile(args["open-prs"], "utf-8")) as { number: number; url: string; body: string }[]) : [];
  const openFor = new Map(openPrs.flatMap((pr) => targetsInMarker(pr.body).map((target) => [target, { number: pr.number, url: pr.url }] as const)));
  const skipped = chosen.filter((target) => openFor.has(target.id)).map((target) => ({ target: target.id, pr: openFor.get(target.id) }));
  const groups = fixGroups(
    chosen.filter((target) => !openFor.has(target.id)),
    args.together
  );

  await rm(path.join(dir, "groups"), { recursive: true, force: true });
  for (const group of groups) await writeGroup(dir, runId, group.key, group.targets, compared);
  const planned = { runId, groups: groups.map((group) => ({ key: group.key, targets: group.targets.map((target) => target.id) })), skipped };
  await writeFile(path.join(dir, "plan.json"), `${JSON.stringify(planned, null, 2)}\n`);
  console.log(
    [
      `${all.length} list types and pages with findings in run ${runId}; ${chosen.length} asked for`,
      ...groups.map((group) => `  ${group.key}: ${group.targets.map((target) => `${target.id} (${target.findings.length})`).join(", ")}`),
      ...skipped.map((skip) => `  ${skip.target}: left out, already fixed in #${skip.pr?.number}`)
    ].join("\n")
  );
}

// One pull request's input: its findings, the pip and CaTH captures of the pages they are on, and
// a pip | CaTH image of each of those pages for the pull request
async function writeGroup(dir: string, runId: string, key: string, targets: FixTarget[], compared: Awaited<ReturnType<typeof readCompared>>) {
  const groupDir = path.join(dir, "groups", key);
  await mkdir(path.join(groupDir, "evidence"), { recursive: true });
  await writeFile(path.join(groupDir, "findings.json"), `${JSON.stringify({ runId, targets }, null, 2)}\n`);
  const pages = new Set(targets.flatMap((target) => target.findings.flatMap((finding) => finding.pages)));
  const pairs = [];
  for (const area of ["lists", "pages"] as const) {
    for (const result of (compared[area]?.results ?? []).filter((result) => pages.has(pageLabel(result)))) {
      const pip = path.join(dir, "baseline", area);
      const cath = path.join(dir, "run/check/cath", area);
      await copyCapture(
        path.join(pip, result.id, result.locale, result.sourceState ?? result.state),
        path.join(groupDir, "pages", area, result.id, result.locale, result.state, "pip")
      );
      await copyCapture(
        path.join(cath, result.id, result.locale, result.targetState ?? result.state),
        path.join(groupDir, "pages", area, result.id, result.locale, result.state, "cath")
      );
      if (result.verdict === "differs") pairs.push(sideBySidePair(result, pip, cath));
    }
  }
  await renderSideBySide(path.join(groupDir, "evidence"), pairs);
}

async function copyCapture(from: string, to: string) {
  if (existsSync(from)) await cp(from, to, { recursive: true, dereference: true });
}

async function pullRequest() {
  const groupDir = confinedPath(required("group"), "--group");
  const { runId, targets } = await readGroup(groupDir);
  const checked = checkVerdicts(
    targets.flatMap((target) => target.findings),
    JSON.parse(await readFile(path.join(groupDir, "verdicts.json"), "utf-8"))
  );
  const evidenceUrl = args["evidence-url"];
  const images = existsSync(path.join(groupDir, "evidence"))
    ? (await readdir(path.join(groupDir, "evidence"))).filter((name) => name.endsWith(".png")).sort()
    : [];
  const { title, body } = buildFixPr({
    runId,
    runUrl: required("run-url"),
    workflowRunId: required("workflow-run-id"),
    workflowUrl: required("workflow-url"),
    base: required("base"),
    targets,
    verdicts: checked,
    evidence: evidenceUrl ? images.map((name) => ({ label: name.replace(/\.png$/, ""), url: `${evidenceUrl}/${encodeURIComponent(name)}` })) : [],
    sharedPr: args["shared-pr"] ? Number(args["shared-pr"]) : undefined
  });
  await writeFile(required("out"), `${JSON.stringify({ title, body, counts: verdictCounts(checked), shared: targets.some((t) => t.id === SHARED_TARGET) })}\n`);
}

async function record() {
  const runId = matching(required("run"), RUN_ID, "--run");
  const outcomes = JSON.parse(await readFile(required("outcomes"), "utf-8")) as Record<string, TargetOutcome>;
  const store = runsContainer(await loadEnvironment(args.env));
  const name = `${FIXES_PREFIX}${runId}.json`;
  const existing = await store.download(name);
  const merged = mergeFixRecord(existing ? (JSON.parse(existing.toString("utf-8")) as FixRecord) : null, runId, outcomes, new Date().toISOString());
  await store.upload(name, Buffer.from(JSON.stringify(merged)), "application/json");
  console.log(`recorded ${Object.keys(outcomes).length} outcomes in ${name}`);
}

async function readGroup(groupDir: string): Promise<{ runId: string; targets: FixTarget[] }> {
  return JSON.parse(await readFile(path.join(groupDir, "findings.json"), "utf-8"));
}

function required(option: keyof typeof args): string {
  const value = args[option];
  if (typeof value !== "string" || !value) throw new Error(`--${option} is needed`);
  return value;
}
