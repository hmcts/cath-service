// What one fix pull request is asked to fix. The hub's visual regression runner sorts a check's
// findings into these and writes one bundle per target; this side reads them back.
export const SHARED_TARGET = "shared";

// Only the findings a person ticked, when they ticked some: a finding the targets do not have is an
// error, so a stale or mistyped id cannot silently fix nothing, and a target left with none is dropped
export function onlyFindings(targets: FixTarget[], ids: string[]): FixTarget[] {
  if (!ids.length) return targets;
  const known = new Set(targets.flatMap((target) => target.findings.map((finding) => finding.id)));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`no finding ${unknown.join(", ")} in what was asked for`);
  const wanted = new Set(ids);
  return targets
    .map((target) => ({ ...target, findings: target.findings.filter((finding) => wanted.has(finding.id)) }))
    .filter((target) => target.findings.length);
}

// The marker a fix pull request's body carries, and the targets read back from one
export function fixMarker(runId: string, targets: string[]): string {
  return `<!-- ui-baseline-fix: run=${runId} targets=${targets.join(",")} -->`;
}

export function targetsInMarker(body: string | null | undefined): string[] {
  return body?.match(/<!-- ui-baseline-fix: run=\S+ targets=(\S+) -->/)?.[1]?.split(",") ?? [];
}

// A target's id as a branch name segment and a bundle's name; the hub names bundles the same way
export function slug(id: string): string {
  return id === "/"
    ? "home"
    : id
        .replace(/^\//, "")
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/-+$/, "")
        .toLowerCase() || "page";
}

export function pageLabel(result: { id: string; locale: string; state: string }): string {
  return `${result.id} ${result.locale}${result.state === "default" ? "" : ` (${result.state})`}`;
}

export interface FixFinding {
  // Stable for the same finding in any run, so a verdict can name it
  id: string;
  area: string;
  category: string;
  change: string;
  detail: string;
  wcag?: string;
  // "<capture id> <locale>[ (<state>)]", as the report names them
  pages: string[];
}

export interface FixTarget {
  // A list type's name in CaTH, a page's CaTH route, or SHARED_TARGET
  id: string;
  kind: "list-type" | "page" | "shared";
  label: string;
  paths?: { pip: string | null; cath: string | null } | null;
  locales: string[];
  findings: FixFinding[];
}

// One compared pair on a page a finding names, as the bundle's results.json lists them
export interface FixResult {
  area: "lists" | "pages";
  id: string;
  locale: string;
  state: string;
  sourceState?: string;
  targetState?: string;
  verdict: string;
}
