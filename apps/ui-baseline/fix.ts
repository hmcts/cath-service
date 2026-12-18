import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { confinedPath, FINDING_ID, FIX_TARGET, matching, STORAGE_ACCOUNT, UUID } from "./cli-input.js";
import { type Bundle, bundlePath, checkBundle, checkMembers } from "./fix-bundle.js";
import { buildFixPr, checkVerdicts, verdictCounts } from "./fix-pr.js";
import { type FixResult, type FixTarget, onlyFindings, pageLabel, SHARED_TARGET, slug, targetsInMarker } from "./fix-targets.js";
import { renderSideBySide, type SideBySidePair, sideBySidePair } from "./side-by-side.js";
import { systemCommand } from "./system-command.js";

// The steps of the ui-baseline-fix workflow (.github/workflows/ui-baseline-fix.yml) that are not
// Claude's, so what decides a pull request is tested code rather than shell:
//   fix.ts fetch --verification <id> --run <id> --target <target> --dir <dir> [--account <name>]
//                the target's bundle from the agent hub's storage, which its visual regression runner wrote
//   fix.ts plan  --dir <dir> [--findings f-1,f-2] [--open-prs <file>]
//                the pull request's findings, captures and evidence, unless an open fix already covers it
//   fix.ts pr    --group <dir> --run-url <url> --workflow-run-id <id> --workflow-url <url> --base <branch>
//                [--evidence-url <url>] [--shared-pr <n>] --out <file>   the pull request's title and body
const execFileAsync = promisify(execFile);
const CONTAINER = "visual-regression";

const { positionals, values: args } = parseArgs({
  allowPositionals: true,
  options: {
    verification: { type: "string" },
    run: { type: "string" },
    target: { type: "string" },
    account: { type: "string", default: "dtsseagenthubaat" },
    dir: { type: "string" },
    group: { type: "string" },
    findings: { type: "string", default: "" },
    "open-prs": { type: "string" },
    "run-url": { type: "string" },
    "workflow-run-id": { type: "string" },
    "workflow-url": { type: "string" },
    base: { type: "string" },
    "evidence-url": { type: "string" },
    "shared-pr": { type: "string" },
    out: { type: "string" }
  }
});

const [command] = positionals;
try {
  if (command === "fetch") await fetchBundle();
  else if (command === "plan") await plan();
  else if (command === "pr") await pullRequest();
  else throw new Error("usage: fix.ts fetch|plan|pr (see the comment at the top of fix.ts)");
} catch (error) {
  console.error(`[ui-baseline fix] ${(error as Error).message}`);
  process.exit(1);
}

async function fetchBundle() {
  const verificationId = matching(required("verification"), UUID, "--verification");
  const runId = matching(required("run"), UUID, "--run");
  const target = matching(required("target"), FIX_TARGET, "--target");
  const account = matching(args.account, STORAGE_ACCOUNT, "--account");
  const dir = confinedPath(required("dir"), "--dir");
  const blob = bundlePath(verificationId, runId, target);

  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "bundle"), { recursive: true });
  const archive = path.join(dir, "bundle.tar.gz");
  await execFileAsync(systemCommand("az"), [
    "storage",
    "blob",
    "download",
    "--auth-mode",
    "login",
    "--account-name",
    account,
    "--container-name",
    CONTAINER,
    "--name",
    blob,
    "--file",
    archive,
    "--only-show-errors",
    "--output",
    "none"
  ]).catch((error: Error & { stderr?: string }) => {
    throw new Error(`could not download ${blob} from ${account}/${CONTAINER}: ${error.stderr?.trim() || error.message}`);
  });
  const { stdout } = await execFileAsync(systemCommand("tar"), ["-tzf", archive]);
  checkMembers(stdout.split("\n").filter(Boolean));
  await execFileAsync(systemCommand("tar"), ["-xzf", archive, "-C", path.join(dir, "bundle"), "--no-same-owner", "--no-same-permissions"]);
  await rm(archive);
  await refuseLinks(path.join(dir, "bundle"));

  const bundle = await readBundle(path.join(dir, "bundle"));
  checkBundle(bundle, { verificationId, runId, target });
  await writeFile(path.join(dir, "run.json"), `${JSON.stringify({ verificationId, runId, target }, null, 2)}\n`);
  console.log(`fetched ${target}'s bundle (${bundle.targets[0].findings.length} findings) of run ${runId}`);
}

async function plan() {
  const dir = confinedPath(required("dir"), "--dir");
  const { verificationId, runId, target } = JSON.parse(await readFile(path.join(dir, "run.json"), "utf-8")) as Record<string, string>;
  const bundleDir = path.join(dir, "bundle");
  const bundle = await readBundle(bundleDir);
  checkBundle(bundle, { verificationId, runId, target });
  const chosen = onlyFindings(
    bundle.targets,
    args.findings
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .map((id) => matching(id, FINDING_ID, "--findings"))
  );

  // An open fix for the same target is left alone, so two pull requests never fix the same one
  const openPrs = args["open-prs"] ? (JSON.parse(await readFile(args["open-prs"], "utf-8")) as { number: number; url: string; body: string }[]) : [];
  const covering = (id: string) => openPrs.find((pr) => targetsInMarker(pr.body).includes(id));
  const open = covering(target);
  const shared = target === SHARED_TARGET ? undefined : covering(SHARED_TARGET);

  await rm(path.join(dir, "group"), { recursive: true, force: true });
  if (!open) await writeGroup(path.join(dir, "group"), bundleDir, runId, chosen);
  const planned = {
    verificationId,
    runId,
    target,
    key: slug(target),
    findings: chosen.flatMap((t) => t.findings).length,
    open: open ? { number: open.number, url: open.url } : null,
    sharedPr: shared?.number ?? null
  };
  await writeFile(path.join(dir, "plan.json"), `${JSON.stringify(planned, null, 2)}\n`);
  console.log(
    open
      ? `${target}: left out, already being fixed in #${open.number}`
      : `${target}: ${planned.findings} of ${bundle.targets[0].findings.length} findings asked for`
  );
}

// The pull request's input: its findings, the pip and CaTH captures of the pages they are on, and a
// pip | CaTH image of each of those pages that differs
async function writeGroup(groupDir: string, bundleDir: string, runId: string, targets: FixTarget[]) {
  await mkdir(path.join(groupDir, "evidence"), { recursive: true });
  await writeFile(path.join(groupDir, "findings.json"), `${JSON.stringify({ runId, targets }, null, 2)}\n`);
  const pages = new Set(targets.flatMap((target) => target.findings.flatMap((finding) => finding.pages)));
  const results = JSON.parse(await readFile(path.join(bundleDir, "results.json"), "utf-8")) as FixResult[];
  const pairs: SideBySidePair[] = [];
  for (const result of results.filter((r) => pages.has(pageLabel(r)))) {
    if (!(["lists", "pages"] as string[]).includes(result.area)) continue;
    const relative = path.join(result.area, result.id, result.locale, result.state);
    const from = path.join(bundleDir, "pages", relative);
    const to = path.join(groupDir, "pages", relative);
    if (!path.resolve(from).startsWith(path.resolve(bundleDir, "pages") + path.sep)) throw new Error(`${relative} is outside the bundle`);
    if (existsSync(from)) await cp(from, to, { recursive: true });
    if (result.verdict === "differs") {
      pairs.push({ ...sideBySidePair(result, "", ""), pip: path.join(to, "pip", "page.png"), cath: path.join(to, "cath", "page.png") });
    }
  }
  await renderSideBySide(path.join(groupDir, "evidence"), pairs);
}

async function pullRequest() {
  const groupDir = confinedPath(required("group"), "--group");
  const { runId, targets } = JSON.parse(await readFile(path.join(groupDir, "findings.json"), "utf-8")) as { runId: string; targets: FixTarget[] };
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
  await writeFile(required("out"), `${JSON.stringify({ title, body, counts: verdictCounts(checked) })}\n`);
}

async function refuseLinks(dir: string): Promise<void> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const links = entries.filter((entry) => !entry.isFile() && !entry.isDirectory());
  if (links.length) throw new Error(`the bundle holds links or special files: ${links.map((entry) => entry.name).join(", ")}`);
}

async function readBundle(dir: string): Promise<Bundle> {
  return JSON.parse(await readFile(path.join(dir, "findings.json"), "utf-8")) as Bundle;
}

function required(option: keyof typeof args): string {
  const value = args[option];
  if (typeof value !== "string" || !value) throw new Error(`--${option} is needed`);
  return value;
}
