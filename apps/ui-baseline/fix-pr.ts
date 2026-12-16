import { type FixFinding, type FixTarget, fixMarker } from "./fix-targets.js";

export const VERDICTS = ["fixed", "intended", "needs-human"] as const;

const ICON: Record<Verdict["verdict"], string> = { fixed: "✅", intended: "➖", "needs-human": "⚠️" };
const HEADING: Record<Verdict["verdict"], string> = { fixed: "Fixed", intended: "Intended difference", "needs-human": "Needs a person" };
const MAX_PAGES_SHOWN = 4;
const MAX_NAMED_IN_TITLE = 3;

// Claude's verdicts, checked against the findings it was given: one for every finding, none for a
// finding it was not given, and each one of the three verdicts with a reason. Anything else fails
// the run, so a pull request never claims a verdict that was not made.
export function checkVerdicts(findings: FixFinding[], written: unknown): Verdict[] {
  if (!Array.isArray(written)) throw new Error("verdicts.json is not a list");
  const known = new Set(findings.map((finding) => finding.id));
  const seen = new Set<string>();
  const problems: string[] = [];
  const verdicts: Verdict[] = [];
  for (const [n, entry] of written.entries()) {
    const { id, verdict, reason } = (entry ?? {}) as Partial<Verdict>;
    const problem = verdictProblem(n, id, verdict, reason, known, seen);
    if (typeof id === "string") seen.add(id);
    if (problem) problems.push(problem);
    else verdicts.push({ id: id as string, verdict: verdict as Verdict["verdict"], reason: (reason as string).trim() });
  }
  for (const finding of findings) if (!seen.has(finding.id)) problems.push(`${finding.id}: no verdict`);
  if (problems.length) throw new Error(`the verdicts do not cover the findings:\n  ${problems.join("\n  ")}`);
  return verdicts;
}

export function verdictCounts(verdicts: Verdict[]): VerdictCounts {
  const count = (verdict: Verdict["verdict"]) => verdicts.filter((v) => v.verdict === verdict).length;
  return { fixed: count("fixed"), intended: count("intended"), needsHuman: count("needs-human") };
}

// The draft pull request's title and body. Finding text comes from captured pages, so it is shown
// only inside code spans, where Markdown, HTML and @mentions have no effect.
export function buildFixPr(input: FixPrInput): { title: string; body: string } {
  const ids = input.targets.map((target) => target.id);
  const labels = input.targets.map((target) => target.label);
  const named =
    labels.length <= MAX_NAMED_IN_TITLE
      ? `${labels.slice(0, -1).join(", ")}${labels.length > 1 ? " and " : ""}${labels.at(-1)}`
      : `${labels.length} list types and pages`;
  const byId = new Map(input.verdicts.map((verdict) => [verdict.id, verdict]));
  const counts = verdictCounts(input.verdicts);
  const lines = [
    `Fixes differences from pip that the [ui-baseline check](${input.runUrl}) found${input.targets.length === 1 ? "" : ` on ${input.targets.map((target) => `\`${target.label}\``).join(", ")}`}.`,
    "",
    `${ICON.fixed} ${counts.fixed} fixed · ${ICON.intended} ${counts.intended} intended · ${ICON["needs-human"]} ${counts.needsHuman} need${counts.needsHuman === 1 ? "s" : ""} a person`,
    "",
    `Opened by [workflow run ${input.workflowRunId}](${input.workflowUrl}) into \`${input.base}\`.`,
    ...(input.sharedPr && !ids.includes("shared")
      ? ["", `Differences shared with other list types and pages are fixed in #${input.sharedPr}, which should be merged first.`]
      : []),
    ...input.targets.flatMap((target) => targetSection(target, byId, input.targets.length > 1)),
    ...(input.evidence.length
      ? [
          "",
          "## Evidence",
          "",
          "pip on the left, CaTH as the check captured it on the right.",
          "",
          ...input.evidence.map((image) => `![${image.label}](${image.url})`)
        ]
      : []),
    "",
    "---",
    "",
    "⚠️ Written unattended from the check's captures. Compare the changed pages with pip before merging, not just the diff.",
    "",
    fixMarker(input.runId, ids)
  ];
  return { title: `fix(ui-baseline): differences from pip on ${named}`, body: lines.join("\n") };
}

// What fixes/<id>.json holds after this dispatch: each target's latest outcome, replacing what an
// earlier dispatch for the same target recorded and keeping the rest
export function mergeFixRecord(existing: FixRecord | null, runId: string, outcomes: Record<string, TargetOutcome>, now: string): FixRecord {
  const before = existing?.runId === runId ? existing.targets : {};
  // The workflow's outcomes do not say which findings were ticked, so what the button recorded with its
  // request is kept; a later request replaces it
  const kept = Object.fromEntries(
    Object.entries(outcomes).map(([target, outcome]) => {
      const findings = outcome.findings ?? (outcome.outcome === "requested" ? undefined : before[target]?.findings);
      return [target, findings ? { ...outcome, findings } : outcome];
    })
  );
  return { runId, updatedAt: now, targets: { ...before, ...kept } };
}

function verdictProblem(n: number, id: unknown, verdict: unknown, reason: unknown, known: Set<string>, seen: Set<string>): string | null {
  if (typeof id !== "string" || !known.has(id)) return `entry ${n + 1}: ${JSON.stringify(id)} is not a finding it was given`;
  if (seen.has(id)) return `${id}: given more than one verdict`;
  if (!VERDICTS.includes(verdict as Verdict["verdict"])) return `${id}: ${JSON.stringify(verdict)} is not one of ${VERDICTS.join(", ")}`;
  if (typeof reason !== "string" || !reason.trim()) return `${id}: no reason`;
  return null;
}

function targetSection(target: FixTarget, byId: Map<string, Verdict>, headed: boolean): string[] {
  const rows = target.findings.map((finding) => {
    const verdict = byId.get(finding.id) as Verdict;
    const pages =
      finding.pages.slice(0, MAX_PAGES_SHOWN).map(code).join(", ") +
      (finding.pages.length > MAX_PAGES_SHOWN ? ` and ${finding.pages.length - MAX_PAGES_SHOWN} more` : "");
    return `| ${ICON[verdict.verdict]} ${HEADING[verdict.verdict]} | ${code(`${finding.category} ${finding.change}: ${finding.detail}`)} | ${pages} | ${cell(verdict.reason)} |`;
  });
  return ["", headed ? `## ${target.label}` : "## Findings", "", "| Verdict | Finding | Pages | Why |", "|---|---|---|---|", ...rows];
}

// A code span that holds any text: backticks cannot close it, and a line break cannot end the table row
function code(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
  const fence = "`".repeat((flat.match(/`+/g) ?? []).reduce((longest, run) => Math.max(longest, run.length), 0) + 1);
  return `${fence} ${flat} ${fence}`;
}

// Claude's own words, kept to one table cell. They can quote the pages it read, so links, images,
// HTML and @mentions are shown as text rather than acted on.
function cell(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[|[\]]/g, "\\$&")
    .replace(/</g, "&lt;")
    .replace(/@/g, "@​");
}

export interface Verdict {
  id: string;
  verdict: (typeof VERDICTS)[number];
  reason: string;
}

export interface VerdictCounts {
  fixed: number;
  intended: number;
  needsHuman: number;
}

export interface FixPrInput {
  runId: string;
  runUrl: string;
  workflowRunId: string;
  workflowUrl: string;
  base: string;
  targets: FixTarget[];
  verdicts: Verdict[];
  evidence: { label: string; url: string }[];
  sharedPr?: number;
}

export interface TargetOutcome {
  // requested: the hosted check started the workflow, which has not recorded anything yet; pr: a
  // draft pull request was opened; no-fix: every finding was intended or left for a person; open: a
  // pull request from an earlier dispatch already covers it; failed: the fix did not finish
  outcome: "requested" | "pr" | "no-fix" | "open" | "failed";
  pr?: { number: number; url: string };
  // The other targets the same pull request covers
  with?: string[];
  // The findings it was asked to fix, when only some of them were ticked on the report
  findings?: string[];
  base?: string;
  counts?: VerdictCounts;
  workflowUrl: string;
  at: string;
}

export interface FixRecord {
  runId: string;
  updatedAt: string;
  targets: Record<string, TargetOutcome>;
}
