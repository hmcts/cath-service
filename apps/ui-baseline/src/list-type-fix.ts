import type { FixRecord, TargetOutcome } from "../fix-pr.js";
import { type Catalogue, type FixTarget, SHARED_TARGET } from "../fix-targets.js";
import { parseVariant } from "../variants.js";
import { FIX_WORKFLOW_URL } from "./fix-dispatch.js";

// A workflow that never recorded what it did (its plan failed, or it was cancelled) leaves the
// request standing; after this long it can be started again
const REQUEST_EXPIRES_MS = 60 * 60 * 1000;
const LOCALE_NAMES: Record<string, string> = { en: "English", cy: "Welsh" };
const CATEGORY_NAMES: Record<string, string> = {
  heading: "Heading",
  table: "Table",
  form: "Form control",
  button: "Button",
  link: "Link",
  text: "Text",
  page: "Page",
  accessibility: "Accessibility"
};

// What a list type's report page shows under "Draft a pull request": the differences from pip a fix
// would take on, what has been done about them so far, and whether it can be started. Null when the
// page is not a list type's, or the list type has no differences of its own to fix.
export function describeListTypeFix(input: {
  runId: string;
  publicationId: string;
  catalogue: Catalogue;
  targets: FixTarget[];
  record: FixRecord | null;
  now: Date;
}): ListTypeFix | null {
  const publication = input.catalogue.publications.find((entry) => entry.id === input.publicationId);
  if (!publication) return null;
  const listType = publication.cathListType ?? publication.listType;
  const target = input.targets.find((entry) => entry.kind === "list-type" && entry.id === listType);
  if (!target) return null;
  const captures = new Set(input.catalogue.publications.filter((entry) => (entry.cathListType ?? entry.listType) === listType).map((entry) => entry.id));
  const onThisListType = (page: string) => captures.has(parseVariant(page.split(" ")[0]).base);
  const shared = input.targets.find((entry) => entry.id === SHARED_TARGET);
  const outcome = input.record?.runId === input.runId ? input.record.targets[listType] : undefined;
  return {
    runId: input.runId,
    publicationId: input.publicationId,
    listType,
    differences: target.findings.map((finding) => ({
      id: finding.id,
      asked: !outcome?.findings || outcome.findings.includes(finding.id),
      what: `${CATEGORY_NAMES[finding.category] ?? finding.category} ${finding.change}`,
      detail: finding.wcag ? `${finding.detail} (WCAG ${finding.wcag})` : finding.detail,
      languages: languagesOf(finding.pages)
    })),
    sharedCount: shared?.findings.filter((finding) => finding.pages.some(onThisListType)).length ?? 0,
    status: statusOf(outcome),
    startable:
      !outcome || outcome.outcome === "failed" || (outcome.outcome === "requested" && input.now.getTime() - Date.parse(outcome.at) > REQUEST_EXPIRES_MS)
  };
}

function languagesOf(pages: string[]): string {
  const locales = new Set(pages.map((page) => page.split(" ")[1]));
  return ["en", "cy"]
    .filter((locale) => locales.has(locale))
    .map((locale) => LOCALE_NAMES[locale])
    .join(", ");
}

function statusOf(outcome: TargetOutcome | undefined): FixStatus | null {
  if (!outcome) return null;
  const others = outcome.with?.length ? ` It also covers ${outcome.with.join(", ")}.` : "";
  switch (outcome.outcome) {
    case "requested":
      return {
        text: "Being drafted",
        colour: "blue",
        note: "Claude is working on it. The pull request will be linked here when it is open.",
        link: { href: FIX_WORKFLOW_URL, text: "Follow the workflow" }
      };
    case "pr":
      return {
        text: "Draft pull request",
        colour: "blue",
        note: `Open for review.${others}`,
        link: outcome.pr && { href: outcome.pr.url, text: `Pull request #${outcome.pr.number}` }
      };
    case "open":
      return {
        text: "Already being fixed",
        colour: "yellow",
        note: "A pull request from an earlier check already covers this list type.",
        link: outcome.pr && { href: outcome.pr.url, text: `Pull request #${outcome.pr.number}` }
      };
    case "no-fix":
      return {
        text: "Nothing to fix",
        colour: "green",
        note: `Claude found no change to make: ${outcome.counts?.intended ?? 0} intended, ${outcome.counts?.needsHuman ?? 0} for a person to decide.`,
        link: { href: outcome.workflowUrl, text: "See why" }
      };
    case "failed":
      return {
        text: "Fix failed",
        colour: "red",
        note: "The workflow did not finish. It can be started again.",
        link: { href: outcome.workflowUrl, text: "See what went wrong" }
      };
  }
}

export interface ListTypeFix {
  runId: string;
  publicationId: string;
  listType: string;
  // asked: whether the fix started was asked to take it on; all of them before one is started
  differences: { id: string; asked: boolean; what: string; detail: string; languages: string }[];
  // Differences on this list type that other list types or pages have too, fixed apart from it
  sharedCount: number;
  status: FixStatus | null;
  startable: boolean;
}

interface FixStatus {
  text: string;
  colour: string;
  note: string;
  link?: { href: string; text: string };
}
