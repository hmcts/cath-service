import { existsSync } from "node:fs";
import { open, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { healthcheck } from "@hmcts-cft/cloud-native-platform";
import type { Express, Request, RequestHandler, Response } from "express";
import express from "express";
import nunjucks from "nunjucks";
import { CHECK_PARTS } from "../cli-input.js";
import type { FixRecord } from "../fix-pr.js";
import { type Catalogue, fixTargets, loadCatalogue, readCompared } from "../fix-targets.js";
import type { ProgressFile } from "../progress.js";
import { FixNotSetUp } from "./fix-dispatch.js";
import { describeListTypeFix, type ListTypeFix } from "./list-type-fix.js";
import { isReportPage, withAppNavigation } from "./report-pages.js";
import { formToken, sameSiteForm } from "./request-forgery.js";
import { describeProgress } from "./run-progress.js";
import { type Runner, type RunRequest, RunRequestError } from "./runs.js";

// The hosted parity check's pages: start a check of CaTH against the pip baseline, or a comparison
// of the files pip and CaTH made for a publication; follow a run; read its report. An internal tool
// for the CaTH team, so English only. There is no sign-in: the app is only reachable over the VPN,
// on an internal host of the private DNS zone (helm/values.yaml).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_LINES = 80;
const CAPTURED_CONTENT_POLICY = "sandbox";
// Far more than 80 lines of a check's log, which are short
const LOG_TAIL_BYTES = 64 * 1024;
// Where make-report.mjs writes the report's own pages: at its top, and one per list, page, journey,
// PDF and Excel file.
// The captured pip and CaTH pages are deeper, under lists/ and data/, so whatever markup they carry
// they are never taken for one.
const REPORT_PAGE_PATH = /^\/(?:(?:lists|pages|journeys|pdfs|excel)\/)?[^/]+\.html$/;
// A list type's page of the report, named for its publication fixture (make-report.mjs), and where its
// content ends
const LIST_PAGE_PATH = /^\/lists\/([A-Za-z0-9-]+)\.html$/;
const MAIN_END = "</main>";
// What the list type page says after its fix was asked for: started, or why it was not
const FIX_NOTICES = ["started", "none-chosen", "not-set-up", "not-started"] as const;
const GOVUK_FRONTEND = path.dirname(fileURLToPath(import.meta.resolve("govuk-frontend/package.json")));
// The report's own stylesheet and the navigation it shares with these pages, served as they are now
// for every report, so one written before them still has them
const REPORT_ASSETS = new Map([
  ["/assets/navigation.css", path.join(__dirname, "assets/navigation.css")],
  ["/assets/navigation.js", path.join(__dirname, "assets/navigation.js")],
  ["/assets/report.css", path.join(__dirname, "../report/report.css")]
]);

export function createApp(options: AppOptions): Express {
  const app = express();
  app.use(healthcheck());

  // The fixtures and route map a run's findings are sorted by, read once: they are part of the image
  let catalogue: Promise<Catalogue> | null = null;
  // What a fix of the list type a finished check's report page shows would take on, and what the fix
  // workflow has done about it. A record that cannot be read is shown as no fix started, rather than
  // failing the page.
  const listTypeFixFor = async (runId: string, publicationId: string): Promise<ListTypeFix | null> => {
    const run = options.runner.get(runId);
    const dir = run?.kind === "check" && run.status === "finished" ? await options.runner.directory(runId) : null;
    if (!dir) return null;
    catalogue ??= loadCatalogue();
    const targets = fixTargets(await readCompared(path.join(dir, "check")), await catalogue);
    const record = await (options.fixes?.(runId) ?? Promise.resolve(null)).catch((error: Error) => {
      console.error(`[ui-baseline] could not read the fixes of run ${runId}: ${error.message}`);
      return null;
    });
    return describeListTypeFix({ runId, publicationId, catalogue: await catalogue, targets, record, now: new Date() });
  };
  // A list type's report page with its "Draft a pull request" section at the end, below the English
  // and Welsh tabs, when it has differences of its own
  const withListTypeFix = async (html: string, runId: string, res: Response): Promise<string> => {
    const publicationId = res.req.path.match(LIST_PAGE_PATH)?.[1];
    const at = html.lastIndexOf(MAIN_END);
    const fix = publicationId && at >= 0 ? await listTypeFixFor(runId, publicationId) : null;
    if (!fix) return html;
    const notice = FIX_NOTICES.find((name) => name === res.req.query.fix) ?? null;
    const section = views.render("list-type-fix.njk", { fix, notice, formToken: res.locals.formToken });
    return `${html.slice(0, at)}${section}${html.slice(at)}`;
  };

  const views = nunjucks.configure([path.join(__dirname, "views"), path.join(__dirname, "../report"), path.join(GOVUK_FRONTEND, "dist")], {
    autoescape: true,
    express: app
  });
  views.addFilter("date", (value: string | undefined) => (value ? new Date(value).toLocaleString("en-GB", { timeZone: "Europe/London" }) : ""));
  app.set("view engine", "njk");
  app.locals.environment = options.environment;

  app.use("/assets", express.static(path.join(GOVUK_FRONTEND, "dist/govuk/assets")));
  app.use("/assets/govuk-frontend.min.css", express.static(path.join(GOVUK_FRONTEND, "dist/govuk/govuk-frontend.min.css")));
  app.use("/assets/govuk-frontend.min.js", express.static(path.join(GOVUK_FRONTEND, "dist/govuk/govuk-frontend.min.js")));
  app.use("/navigation.css", express.static(path.join(__dirname, "assets/navigation.css")));
  app.use("/navigation.js", express.static(path.join(__dirname, "assets/navigation.js")));
  app.use("/draft-pr.js", express.static(path.join(__dirname, "assets/draft-pr.js")));
  app.use("/app.css", express.static(path.join(__dirname, "assets/app.css")));
  app.use(express.urlencoded({ extended: false }));
  app.use(formToken());

  app.get("/", async (_req, res) => {
    res.render("index", { runs: options.runner.list(), baseline: await options.baselineStatus() });
  });

  app.post("/runs", sameSiteForm(), async (req, res) => {
    try {
      const run = options.runner.start(requestFrom(req.body as Record<string, string | string[]>));
      res.redirect(`/runs/${run.id}`);
    } catch (error) {
      if (!(error instanceof RunRequestError)) throw error;
      const body = req.body as Record<string, string | string[]>;
      // The parts of a check of everything that were ticked, to tick them again
      const chosenParts = body.partsShown ? [body.parts ?? []].flat() : null;
      res
        .status(400)
        .render("index", { runs: options.runner.list(), baseline: await options.baselineStatus(), errorMessage: error.message, data: body, chosenParts });
    }
  });

  app.get("/runs/:id", async (req, res) => {
    const run = options.runner.get(req.params.id);
    if (!run) return res.status(404).render("not-found");
    const dir = await options.runner.directory(run.id);
    const log = dir && existsSync(path.join(dir, "log.txt")) ? await logTail(path.join(dir, "log.txt")) : "";
    const files = run.kind === "files" && dir ? await readJson(path.join(dir, "files/compare/files-compare.json")) : null;
    // Where the publication is in each app
    const links = run.kind === "files" && dir ? await readJson(path.join(dir, "files/compare/links.json")) : null;
    // How far a check has got, as it writes it (check.ts)
    const progressFile = run.kind === "check" && dir ? await readJson<ProgressFile>(path.join(dir, "check/progress.json")) : null;
    const progress = progressFile ? describeProgress(progressFile, run.status) : null;
    res.render("run", { run, log, files, links, progress, hasReport: run.kind === "check" && !!dir && existsSync(path.join(dir, "check/report/index.html")) });
  });

  // The "Create draft pull request" button of a list type's report page. Only a list type with
  // differences of its own, whose fix has not been started (or failed, or was never picked up), can
  // be started, so reposting the form does not start a second agent. Only the differences ticked
  // go to Claude; one this list type does not have is ignored.
  app.post("/runs/:id/fixes", sameSiteForm(), async (req, res) => {
    const runId = String(req.params.id);
    const body = req.body as Record<string, string | string[] | undefined>;
    const publicationId = String(body.publication ?? "");
    const fix = LIST_PAGE_PATH.test(`/lists/${publicationId}.html`) ? await listTypeFixFor(runId, publicationId) : null;
    if (!fix) return res.status(404).render("not-found");
    const back = (notice?: (typeof FIX_NOTICES)[number]) =>
      res.redirect(303, `/runs/${encodeURIComponent(runId)}/report/lists/${publicationId}.html${notice ? `?fix=${notice}` : ""}#draft-pr`);
    if (!fix.startable) return back();
    const ticked = new Set([body.findings ?? []].flat());
    const chosen = fix.differences.filter((difference) => ticked.has(difference.id)).map((difference) => difference.id);
    if (!chosen.length) return back("none-chosen");
    try {
      if (!options.startFix) throw new FixNotSetUp(["GitHub App"]);
      // All of them is the workflow's own default, so the list is left out then
      await options.startFix(runId, fix.listType, chosen.length === fix.differences.length ? [] : chosen);
      return back("started");
    } catch (error) {
      console.error(`[ui-baseline] could not start the fix of ${fix.listType} for run ${runId}: ${(error as Error).message}`);
      return back(error instanceof FixNotSetUp ? "not-set-up" : "not-started");
    }
  });

  // A check's report and a file comparison's extracted texts, served from the run's directory
  app.use(
    "/runs/:id/report",
    runFiles(options.runner, options.dataDir, "check/report", {
      linkBack: (html, id, res) => withListTypeFix(withAppNavigation(views, html, id), id, res),
      waitForBaseline: true
    })
  );
  app.use("/runs/:id/files", runFiles(options.runner, options.dataDir, "files/compare"));

  app.use((_req: Request, res: Response) => res.status(404).render("not-found"));
  return app;
}

// linkBack: gives a report page served here the app's links back to its run and to all runs. The report is also
// opened outside this app (zipped into a PR's evidence, served by the command line), where those
// links would go nowhere, so they are added as it is served rather than when it is written.
// waitForBaseline: a check's report links into its baseline, so it waits for the baseline to be on
// this pod's disk; nothing else does, as a baseline is several hundred megabytes.
function runFiles(
  runner: Runner,
  dataDir: string,
  subdirectory: string,
  { linkBack, waitForBaseline = false }: { linkBack?: (html: string, runId: string, res: Response) => Promise<string>; waitForBaseline?: boolean } = {}
) {
  // One file server per run's folder, made when it is first asked for, not on every request
  const servers = new Map<string, RequestHandler>();
  const serverFor = (root: string) => {
    const server = servers.get(root) ?? express.static(root, { dotfiles: "deny" });
    servers.set(root, server);
    return server;
  };
  return async (req: Request, res: Response, next: () => void) => {
    const id = String(req.params.id);
    const dir = runner.get(id) && (await runner.directory(id, { waitForBaseline }));
    if (!dir) return res.status(404).render("not-found");
    const root = path.join(dir, subdirectory);
    if (!(await servable(dataDir, root, req.path))) return res.status(404).render("not-found");
    // Nothing a run holds is read as a type other than the one it is served as
    res.setHeader("X-Content-Type-Options", "nosniff");
    const asset = linkBack && REPORT_ASSETS.get(req.path);
    if (asset) return res.sendFile(asset);
    const page = linkBack && req.path.endsWith(".html") ? await reportPage(root, req.path) : null;
    if (page && linkBack) return res.type("html").send(await linkBack(page, id, res));
    // Anything else is what CaTH and pip showed, or files they made: shown sandboxed, so no script in
    // it runs, and it has an origin of its own rather than this app's
    res.setHeader("Content-Security-Policy", CAPTURED_CONTENT_POLICY);
    serverFor(root)(req, res, next);
  };
}

// A run's report links into its baseline with symlinks, which are archived as links and restored
// from storage. So a file is served only if, with every symlink followed, it is inside the app's data
// folder (the runs and baselines): a link planted in a stored archive cannot reach the pod's own files,
// such as /proc/self/environ. A path that does not exist is left to express.static, which finds nothing.
async function servable(dataDir: string, root: string, requestPath: string): Promise<boolean> {
  const relative = safeDecode(requestPath);
  if (relative === null) return false;
  const file = await realpath(path.join(root, relative)).catch(() => null);
  if (file === null) return true;
  const allowed = await realpath(dataDir);
  return file === allowed || file.startsWith(`${allowed}${path.sep}`);
}

// A page of the report itself, as make-report.mjs wraps it, rather than one of the captured pip or
// CaTH pages kept beside it; null for anything else, which is served as it is
async function reportPage(root: string, requestPath: string): Promise<string | null> {
  const relative = safeDecode(requestPath);
  if (relative === null || !REPORT_PAGE_PATH.test(relative) || relative.split("/").some((segment) => segment.startsWith("."))) return null;
  const file = path.join(root, relative);
  if (!file.startsWith(`${root}${path.sep}`) || !existsSync(file)) return null;
  const html = await readFile(file, "utf-8").catch(() => null);
  return html && isReportPage(html) ? html : null;
}

// A JSON file a run writes, or null when it is not there yet or is read while it is being written:
// the run page is refreshed as a run goes, and files-compare.json and links.json are not replaced whole
async function readJson<T = unknown>(file: string): Promise<T | null> {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(await readFile(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function requestFrom(body: Record<string, string | string[]>): RunRequest {
  const list = (value: string | string[] | undefined) =>
    [value ?? ""]
      .flat()
      .join(" ")
      .split(/[\s,]+/)
      .filter(Boolean);
  if (body.kind === "files")
    return {
      kind: "files",
      pipArtefactId: String(body.pipArtefactId ?? "").trim(),
      cathArtefactId: String(body.cathArtefactId ?? "").trim(),
      name: String(body.name ?? "").trim() || undefined
    };
  if (body.scope === "list-types") return { kind: "check", scope: "list-types", listTypes: list(body.listTypes).map((name) => name.toUpperCase()) };
  if (body.scope === "routes") return { kind: "check", scope: "routes", routes: list(body.routes) };
  // The start page lists the parts of a check of everything, all ticked; one posted without that list
  // (partsShown) checks all of them
  if (!body.partsShown) return { kind: "check", scope: "all" };
  const chosen = new Set([body.parts ?? []].flat());
  const skip = CHECK_PARTS.filter((part) => !chosen.has(part));
  return { kind: "check", scope: "all", ...(skip.length ? { skip } : {}) };
}

// The end of a run's log, read from the end of the file: a check of all of CaTH writes a line per
// capture, and the run page is refreshed while it runs, so the whole file is not read each time
async function logTail(file: string, lines = LOG_LINES): Promise<string> {
  const handle = await open(file, "r");
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, LOG_TAIL_BYTES);
    const { buffer } = await handle.read(Buffer.alloc(length), 0, length, size - length);
    // Read from part way through a line, the first line is partial, so it is left out
    const text = buffer.toString("utf-8");
    const whole = length < size ? text.slice(text.indexOf("\n") + 1) : text;
    return whole.trimEnd().split("\n").slice(-lines).join("\n");
  } finally {
    await handle.close();
  }
}

export interface AppOptions {
  environment: string;
  runner: Runner;
  // Where the runs and baselines are kept; only files inside it are served
  dataDir: string;
  // Which stored baseline checks compare against, for the start page
  baselineStatus: () => Promise<{ ready: boolean; description: string }>;
  // What the ui-baseline-fix workflow recorded for a run (fixes/<id>.json); none when not given
  fixes?: (runId: string) => Promise<FixRecord | null>;
  // Starts the fix workflow for one list type of a finished check, for the findings given (all of them
  // when none are), and records that it was asked for; throws FixNotSetUp when the pod has no GitHub
  // App to start it with
  startFix?: (runId: string, listType: string, findings: string[]) => Promise<void>;
}
