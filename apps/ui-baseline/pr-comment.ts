import { execFileSync } from "node:child_process";
import { NOT_DECIDING } from "./core/compare/compare.js";
import type { CompareSummary, ReviewResult } from "./core/index.js";
import { systemCommand } from "./system-command.js";

// The PR comment for a parity check: verdict first, then what needs fixing, then what needs a human,
// with intended differences and per-page detail folded away. One comment per PR, found again by the
// marker and updated in place, so repeated runs never pile up comments. Evidence files are attached
// by the dev under the Evidence heading, since GitHub only takes attachments through its web editor.
export const COMMENT_MARKER = "<!-- parity-check -->";
const MAX_ROWS = 25;
const ICON = { defect: "❌", "needs-human": "⚠️", intended: "✅" } as const;

export function buildComment(input: CommentInput): string {
  const reviewed = input.reviews.length > 0;
  const items = input.reviews.flatMap((review) => review.items.filter((item) => item.review));
  const by = (verdict: keyof typeof ICON) => items.filter((item) => item.review?.verdict === verdict);
  const defects = by("defect");
  const needsHuman = by("needs-human");
  const intended = by("intended");
  const failures = input.reviews.flatMap((review) => review.failures ?? []);

  const differ = [
    ...(input.pagesChecked ? [`${input.pagesDiffer.length} of ${input.pagesChecked} page${input.pagesChecked === 1 ? "" : "s"}`] : []),
    ...(input.journeys ? [`${input.journeys.differ.length} of ${input.journeys.compared} journey run${input.journeys.compared === 1 ? "" : "s"}`] : [])
  ];
  const headline = reviewed
    ? `${defects.length ? `❌ ${defects.length} defect${defects.length === 1 ? "" : "s"}` : "✅ no defects"} · ⚠️ ${needsHuman.length} need${needsHuman.length === 1 ? "s" : ""} a human · ✅ ${intended.length} intended`
    : `${differ.join(" and ") || "0 pages"} differ from pip · not reviewed against a ticket`;
  const checked = [
    ...(input.pagesChecked ? [`${input.pagesChecked} page${input.pagesChecked === 1 ? "" : "s"}`] : []),
    ...(input.journeys ? [`${input.journeys.compared} journey run${input.journeys.compared === 1 ? "" : "s"}`] : [])
  ];

  const table = (rows: typeof items) =>
    [
      "| | Finding | Pages | Why |",
      "|---|---|---|---|",
      ...rows.slice(0, MAX_ROWS).map((item) => {
        const review = item.review as NonNullable<typeof item.review>;
        const reason = `${review.investigated?.outcome === "answered" ? "🔎 " : ""}${cell(review.reason)}`;
        const why = review.evidence ? `${reason}<br>${quoteEvidence(review.evidence)}` : reason;
        return `| ${ICON[review.verdict]} | **${cell(item.category)} · ${cell(item.change.replace(/-/g, " "))}**<br>${cell(truncate(item.detail, 220))} | ${cell(pagesLabel(item.pages))} | ${why} |`;
      }),
      ...(rows.length > MAX_ROWS ? [`| | _…and ${rows.length - MAX_ROWS} more in the full report_ | | |`] : [])
    ].join("\n");

  const pages = input.pages.map((page) => `| ${cell(page.label)} | ${page.english} | ${page.welsh} |`).join("\n");

  return [
    COMMENT_MARKER,
    `## Parity with pip${input.ticket ? `: ticket #${input.ticket}` : ""}`,
    `**${headline}**`,
    "",
    failures.length
      ? `> [!WARNING]\n> The reviewer failed on part of the review, so those differences are listed as needing a human:\n${failures
          .slice(0, 5)
          .map((failure) => `> - ${cell(failure)}`)
          .join("\n")}${failures.length > 5 ? `\n> - …and ${failures.length - 5} more` : ""}\n`
      : "",
    `Checked ${checked.join(" and ") || "0 pages"} in English and Welsh against the pip baseline, with CaTH seeded from the same fixtures.`,
    "",
    reviewed && defects.length ? `### Defects\n${table(defects)}\n` : "",
    reviewed && needsHuman.length ? `### Needs a human\n${table(needsHuman)}\n` : "",
    items.some((item) => item.review?.investigated?.outcome === "answered")
      ? "🔎 marks a verdict reached by reading both apps' source and captures, rather than from the difference alone.\n"
      : "",
    reviewed && intended.length
      ? `<details><summary>${intended.length} intended difference${intended.length === 1 ? "" : "s"}</summary>\n\n${table(intended)}\n\n</details>\n`
      : "",
    !reviewed && input.comparisons.length ? `<details><summary>Findings by category</summary>\n\n${categorySummary(input.comparisons)}\n\n</details>\n` : "",
    accessibilitySection(input.accessibility ?? input.comparisons),
    input.files
      ? input.files.differ.length
        ? `### PDF and Excel files\n${input.files.differ.length} of ${input.files.compared} files differ from pip (PDFs by text only):\n${input.files.differ.map((file) => `- ${cell(file)}`).join("\n")}\n`
        : `### PDF and Excel files\nAll ${input.files.compared} files match pip (PDFs by text only).\n`
      : "",
    input.urls
      ? input.urls.mismatches.length
        ? `### pip's URLs\n${input.urls.mismatches.length} of ${input.urls.checked} pip URLs do not work in CaTH:\n${input.urls.mismatches
            .slice(0, MAX_ROWS)
            .map((url) => `- ${cell(url)}`)
            .join("\n")}${input.urls.mismatches.length > MAX_ROWS ? `\n- _…and ${input.urls.mismatches.length - MAX_ROWS} more in the full report_` : ""}\n`
        : `### pip's URLs\nAll ${input.urls.checked} pip URLs work in CaTH${input.urls.explained ? ` (${input.urls.explained} as the route map explains)` : ""}.\n`
      : "",
    input.journeys
      ? input.journeys.differ.length
        ? `### Journeys\n${input.journeys.differ.length} of ${input.journeys.compared} journey runs differ from pip:\n${input.journeys.differ.map((journey) => `- ${cell(journey)}`).join("\n")}\n`
        : `### Journeys\nAll ${input.journeys.compared} journey runs match pip, step by step.\n`
      : "",
    input.pages.length ? `<details><summary>Pages checked</summary>\n\n| Page | English | Welsh |\n|---|---|---|\n${pages}\n\n</details>\n` : "",
    input.skipped.length
      ? `<details><summary>${input.skipped.length} not checked</summary>\n\n${input.skipped.map((s) => `- ${cell(s)}`).join("\n")}\n\n</details>\n`
      : "",
    "### Evidence",
    `<!-- Drag the files from the check's evidence folder below this line: ${input.evidence.join(", ")} -->`,
    `_Expected: ${input.evidence.map((file) => `\`${file}\``).join(", ")}. Unzip \`report.zip\` and open \`index.html\` for the full side-by-side report._\n`,
    "",
    "---",
    `Checked commit \`${input.commit}\` by ${input.ranBy} against \`${input.target}\` · baseline \`${input.baseline}\` · ${new Date(input.ranAt).toUTCString()}`,
    "",
    "<sub>Run it yourself: `yarn ui-baseline:check" +
      (input.ticket ? ` --ticket ${input.ticket}` : "") +
      "`. A difference is only *intended* when the ticket or a known pip defect explains it, quoted above.</sub>"
  ]
    .filter((line) => line !== "")
    .join("\n");
}

// Creates the parity comment on the PR, or updates the one the signed-in user posted before. Another
// user's (a teammate's check) is left alone: GitHub refuses to let anyone else edit it.
export function postComment(repo: string, pr: number, body: string): string {
  const login = execFileSync(systemCommand("gh"), ["api", "user", "--jq", ".login"], { encoding: "utf-8" }).trim();
  // --slurp gives one array of pages; without it gh prints each page's array after the last, which is not JSON
  const pages = JSON.parse(
    execFileSync(systemCommand("gh"), ["api", `repos/${repo}/issues/${pr}/comments`, "--paginate", "--slurp"], { encoding: "utf-8" })
  ) as { id: number; body: string; html_url: string; user?: { login: string } }[][];
  const comments = pages.flat();
  const existing = comments.find((comment) => comment.body.includes(COMMENT_MARKER) && comment.user?.login === login);
  const response = existing
    ? execFileSync(systemCommand("gh"), ["api", "--method", "PATCH", `repos/${repo}/issues/comments/${existing.id}`, "-f", `body=${body}`], {
        encoding: "utf-8"
      })
    : execFileSync(systemCommand("gh"), ["api", "--method", "POST", `repos/${repo}/issues/${pr}/comments`, "-f", `body=${body}`], { encoding: "utf-8" });
  return (JSON.parse(response) as { html_url: string }).html_url;
}

function categorySummary(comparisons: CompareSummary[]): string {
  const counts = new Map<string, number>();
  for (const summary of comparisons) {
    for (const result of summary.results)
      for (const finding of result.findings.filter((f) => !NOT_DECIDING.has(f.category))) counts.set(finding.category, (counts.get(finding.category) ?? 0) + 1);
  }
  return [
    "| Category | Findings |",
    "|---|---|",
    ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([category, count]) => `| ${category} | ${count} |`)
  ].join("\n");
}

// CaTH's own accessibility issues, by check, from every area checked. They are not differences from
// pip, so they are not reviewed against the ticket: each is for the team to fix or accept.
function accessibilitySection(summaries: CompareSummary[]): string {
  const patterns = summaries.flatMap((summary) => summary.accessibilityPatterns ?? []);
  if (!summaries.some((summary) => summary.accessibilityPatterns)) return "";
  if (!patterns.length) return "### Accessibility\nThe checks found no accessibility issues in CaTH's pages.\n";
  const byCheck = [...Map.groupBy(patterns, (p) => p.change).entries()]
    .map(([check, group]) => ({ check, group, pages: new Set(group.flatMap((p) => p.pages)) }))
    .sort((a, b) => b.pages.size - a.pages.size);
  const pageCount = new Set(patterns.flatMap((p) => p.pages)).size;
  const rows = byCheck
    .slice(0, MAX_ROWS)
    .map(
      ({ check, group, pages }) =>
        `| ${cell(check.replace(/-/g, " "))} | ${cell(group[0].wcag)} | ${cell(pagesLabel([...pages]))} | ${cell(truncate(group[0].detail, 160))}${group.length > 1 ? ` <sub>and ${group.length - 1} more</sub>` : ""} |`
    );
  return [
    "### Accessibility",
    `${byCheck.length} check${byCheck.length === 1 ? "" : "s"} found issues on ${pageCount} page state${pageCount === 1 ? "" : "s"}, checking CaTH on its own against WCAG 2.2, so these include issues pip has too. Keyboard behaviour, timeouts, zoom and screen reader announcements still need testing by hand.`,
    "",
    "<details><summary>Issues by check</summary>",
    "",
    "| Check | WCAG | Pages | Example |",
    "|---|---|---|---|",
    ...rows,
    ...(byCheck.length > MAX_ROWS ? [`| _…and ${byCheck.length - MAX_ROWS} more in the full report_ | | | |`] : []),
    "",
    "</details>",
    ""
  ].join("\n");
}

function pagesLabel(pages: string[]): string {
  // A page is "<id> <locale>", with " (<state>)" after it for a mobile capture or a journey step
  const languages = (page: string) => ({ cy: "Welsh", en: "English" })[page.match(/ (en|cy)( \(.*\))?$/)?.[1] ?? ""] ?? "";
  const ids = [...new Set(pages.map((page) => page.replace(/ (en|cy)( \(.*\))?$/, "")))];
  if (ids.length === 1) return `${ids[0]} (${[...new Set(pages.map(languages))].filter(Boolean).join(", ")})`;
  return `${ids.length} pages`;
}

function quoteEvidence(evidence: string): string {
  return `<sub>“${cell(truncate(evidence, 160))}”</sub>`;
}

function truncate(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

// Table cells cannot contain pipes or newlines; angle brackets would be read as HTML
function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface CommentInput {
  ticket?: string;
  target: string;
  baseline: string;
  commit: string;
  ranBy: string;
  ranAt: string;
  evidence: string[];
  pagesChecked: number;
  pagesDiffer: string[];
  pages: { label: string; english: string; welsh: string }[];
  skipped: string[];
  comparisons: CompareSummary[];
  // Where CaTH's own accessibility findings come from, when not just the comparisons (journey steps too)
  accessibility?: CompareSummary[];
  reviews: ReviewResult[];
  // The PDF and Excel files compared, and a line for each that differs
  files?: { compared: number; differ: string[] };
  // pip's journeys run in CaTH (one run per journey and language), and a line for each that differs
  journeys?: { compared: number; differ: string[] };
  // pip's URLs requested in CaTH (one per URL and language), how many the route map explains, and a line for each that does not work
  urls?: { checked: number; explained: number; mismatches: string[] };
}
