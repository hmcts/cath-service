import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AccessibilityFinding } from "./core/compare/accessibility.js";
import { patternDetail } from "./core/compare/compare.js";
import type { CompareSummary, Finding } from "./core/index.js";
import type { PublicationFixture } from "./fixtures/manifest.js";
import { loadManifest } from "./fixtures/manifest.js";
import { pageId } from "./scope.js";
import type { UrlRouteEntry } from "./urls.js";
import { parseVariant } from "./variants.js";

export const SHARED_TARGET = "shared";
export const MAX_TARGETS_TOGETHER = 10;

const PARITY_DIR = path.dirname(fileURLToPath(import.meta.url));
const AREAS = ["lists", "pages"] as const;

// What a check found, sorted into what a fix pull request covers: one list type, one other page, or
// the findings seen on more than one of those, which are one cause (a shared template, layout or
// locale) and so are fixed once, in a pull request of their own. Findings are keyed as compare.ts
// groups them into patterns, so the same change on two pages is one finding with both pages.
export function fixTargets(compared: Compared, catalogue: Catalogue): FixTarget[] {
  const locate = locator(catalogue);
  const byKey = new Map<string, { finding: Omit<FixFinding, "id" | "pages">; pages: Set<string>; targets: Set<string> }>();
  const targets = new Map<string, FixTarget>();

  for (const area of AREAS) {
    const summary = compared[area];
    if (!summary) continue;
    for (const result of [...summary.results, ...(summary.targetOnly ?? [])]) {
      const target = locate(result.id);
      const page = pageLabel(result);
      const found = [
        ...("findings" in result && result.verdict === "differs" ? result.findings.filter((finding) => finding.category !== "axe-inherited") : []).map(
          (finding) => differenceOf(area, finding)
        ),
        ...(result.accessibility ?? []).map((finding) => accessibilityOf(area, finding))
      ];
      if (!found.length) continue;
      const entry = targets.get(target.id) ?? { ...target, locales: [], findings: [] };
      if (!entry.locales.includes(result.locale)) entry.locales.push(result.locale);
      targets.set(target.id, entry);
      for (const finding of found) {
        const key = findingKey(finding);
        const grouped = byKey.get(key) ?? { finding, pages: new Set<string>(), targets: new Set<string>() };
        grouped.pages.add(page);
        grouped.targets.add(target.id);
        byKey.set(key, grouped);
      }
    }
  }

  const shared: FixTarget = { id: SHARED_TARGET, kind: "shared", label: "Shared by several list types or pages", locales: [], findings: [] };
  for (const [key, { finding, pages, targets: on }] of byKey) {
    const placed = { ...finding, id: findingId(key), pages: [...pages].sort() };
    const owner = on.size > 1 ? shared : (targets.get([...on][0]) as FixTarget);
    owner.findings.push(placed);
    if (owner === shared)
      for (const id of on) for (const locale of targets.get(id)?.locales ?? []) if (!shared.locales.includes(locale)) shared.locales.push(locale);
  }

  return [shared, ...[...targets.values()].sort(byKindThenLabel)]
    .filter((target) => target.findings.length)
    .map((target) => ({ ...target, locales: [...target.locales].sort(), findings: [...target.findings].sort((a, b) => a.id.localeCompare(b.id)) }));
}

// The targets one dispatch asked for, in the order they were asked: an unknown name is an error, so
// a typo is not taken for "nothing to fix"
export function selectTargets(all: FixTarget[], asked: string[]): FixTarget[] {
  if (!asked.length) return all;
  const unknown = asked.filter((id) => !all.some((target) => target.id === id));
  if (unknown.length) throw new Error(`no findings for ${unknown.join(", ")} in this run (it has ${all.map((target) => target.id).join(", ") || "none"})`);
  return asked.map((id) => all.find((target) => target.id === id) as FixTarget);
}

// Only the findings a person ticked on the report, when they ticked some: a finding the targets do not
// have is an error, so a stale or mistyped id cannot silently fix nothing, and a target left with none
// is dropped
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

// How the chosen targets become pull requests: each its own, or all but the shared one together.
// Shared findings always get a pull request of their own, so a layout fix is made and reviewed once.
export function fixGroups(targets: FixTarget[], together: boolean): FixGroup[] {
  const shared = targets.filter((target) => target.kind === "shared");
  const rest = targets.filter((target) => target.kind !== "shared");
  if (together && rest.length > MAX_TARGETS_TOGETHER)
    throw new Error(`${rest.length} list types and pages is more than one pull request takes (${MAX_TARGETS_TOGETHER}): dispatch them in smaller groups`);
  const groups = together && rest.length > 1 ? [rest] : rest.map((target) => [target]);
  return [...shared.map((target) => [target]), ...groups].map((members) => ({
    key:
      members.length === 1
        ? slug(members[0].id)
        : `group-${shortHash(
            members
              .map((m) => m.id)
              .sort()
              .join(",")
          )}`,
    targets: members
  }));
}

// The marker a fix pull request's body carries, and the targets read back from one
export function fixMarker(runId: string, targets: string[]): string {
  return `<!-- ui-baseline-fix: run=${runId} targets=${targets.join(",")} -->`;
}

export function targetsInMarker(body: string | null | undefined): string[] {
  return body?.match(/<!-- ui-baseline-fix: run=\S+ targets=(\S+) -->/)?.[1]?.split(",") ?? [];
}

// A target's id as a branch name segment
export function slug(id: string): string {
  return id === "/"
    ? "home"
    : id
        .replace(/^\//, "")
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/-+$/, "")
        .toLowerCase() || "page";
}

// The lists and pages comparisons of a check's output directory, where there are any
export async function readCompared(checkDir: string): Promise<Compared> {
  const read = async (area: (typeof AREAS)[number]) => {
    const file = path.join(checkDir, "compare", area, "compare.json");
    return existsSync(file) ? (JSON.parse(await readFile(file, "utf-8")) as CompareSummary) : null;
  };
  return { lists: await read("lists"), pages: await read("pages") };
}

export async function loadCatalogue(): Promise<Catalogue> {
  const routeMap = JSON.parse(await readFile(path.join(PARITY_DIR, "routes/route-map.json"), "utf-8")) as { routes: UrlRouteEntry[] };
  return { publications: (await loadManifest()).publications, routes: routeMap.routes };
}

export function pageLabel(result: { id: string; locale: string; state: string }): string {
  return `${result.id} ${result.locale}${result.state === "default" ? "" : ` (${result.state})`}`;
}

function locator(catalogue: Catalogue): (captureId: string) => Omit<FixTarget, "locales" | "findings"> {
  const publications = new Map(catalogue.publications.map((publication) => [publication.id, publication]));
  const routes = new Map(catalogue.routes.map((route) => [pageId(route.pip), route]));
  return (captureId) => {
    const { base } = parseVariant(captureId);
    const publication = publications.get(base);
    if (publication) {
      const listType = publication.cathListType ?? publication.listType;
      return { id: listType, kind: "list-type", label: listType, paths: publication.paths };
    }
    const route = routes.get(base);
    if (route) return { id: route.cath ?? route.pip, kind: "page", label: route.cath ?? route.pip, paths: { pip: route.pip, cath: route.cath } };
    return { id: base, kind: "page", label: base, paths: null };
  };
}

function differenceOf(area: string, finding: Finding): Omit<FixFinding, "id" | "pages"> {
  return { area, category: finding.category, change: finding.change, detail: patternDetail(finding) };
}

function accessibilityOf(area: string, finding: AccessibilityFinding): Omit<FixFinding, "id" | "pages"> {
  return { area, category: "accessibility", change: finding.change, detail: finding.detail.replace(/ \(×\d+\)$/, ""), wcag: finding.wcag };
}

function findingKey(finding: Omit<FixFinding, "id" | "pages">): string {
  return `${finding.area}|${finding.category}|${finding.change}|${finding.detail}`;
}

function findingId(key: string): string {
  return `f-${shortHash(key)}`;
}

function shortHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 10);
}

function byKindThenLabel(a: FixTarget, b: FixTarget): number {
  return (a.kind === b.kind ? 0 : a.kind === "list-type" ? -1 : 1) || a.label.localeCompare(b.label);
}

export interface Compared {
  lists: CompareSummary | null;
  pages: CompareSummary | null;
}

export interface Catalogue {
  publications: Pick<PublicationFixture, "id" | "listType" | "cathListType" | "paths">[];
  routes: Pick<UrlRouteEntry, "pip" | "cath">[];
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

export interface FixGroup {
  // The branch segment: the target's slug, or a hash of the targets a combined pull request covers
  key: string;
  targets: FixTarget[];
}
