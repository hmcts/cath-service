// Whether each URL pip served still works in CaTH: requested on CaTH as it was on pip (its path and
// query, with pip's ids swapped for CaTH's), signed in as the user pip showed it to, in English and
// Welsh. Redirects are followed one hop at a time, so where a URL lands and how it got there are both
// known. Bookmarks and links in old emails only keep working where the address itself does.
import { pageId } from "./scope.js";

const MAX_HOPS = 5;
const PERMANENT = new Set([301, 308]);

// What a pip URL should do in CaTH, from its route-map entry, list fixture or recorded decision
export function expectationFor(entry: UrlRouteEntry): Expectation {
  if (entry.urlExpect) return { kind: "explained", status: entry.urlExpect.status, path: entry.urlExpect.path, reason: entry.urlExpect.reason };
  if (entry.decision === "drop")
    return entry.redirectTo
      ? { kind: "redirect", path: entry.redirectTo }
      : { kind: "explained", status: 404, reason: entry.reason ?? "dropped: CaTH has no page for it" };
  if (!entry.cath && entry.decision !== "build")
    return { kind: "missing", reason: "CaTH has no page for it, and no decision is recorded in routes/route-map.json" };
  // A journey step only means something part way through its journey, so out of it any answer but an error will do
  if (entry.pipCategory === "journey-step") return { kind: "exists" };
  return { kind: "page", path: entry.pip };
}

// Each pip URL, as the targets the check requests
export function urlTargets(input: UrlTargetInput): UrlTarget[] {
  const swap = (pipUrl: string) => {
    const url = new URL(pipUrl, "http://pip");
    const query = new URLSearchParams();
    for (const [name, value] of url.searchParams) query.set(name, input.ids.get(value) ?? value);
    return `${url.pathname}${query.size ? `?${query}` : ""}`;
  };
  const targets: Omit<UrlTarget, "locale" | "url">[] = [
    ...input.routes.map((entry) => {
      const captured = input.pageUrls.get(pageId(entry.pip));
      const expect = expectationFor(entry);
      // Without the address pip was captured at there are no ids to ask for, so only the route can be checked
      return {
        id: pageId(entry.pip),
        kind: "page" as const,
        pip: swap(captured ?? entry.pip),
        viewAs: entry.pipRole,
        expect: !captured && expect.kind === "page" ? ({ kind: "exists" } as const) : expect
      };
    }),
    ...input.lists.map((list) => ({
      id: list.id,
      kind: "list" as const,
      pip: `${list.pipPath}?artefactId=${encodeURIComponent(list.artefactId)}`,
      viewAs: list.viewAs,
      expect: list.decision
        ? expectationFor({ pip: list.pipPath, cath: null, pipCategory: "list-page", pipRole: null, ...list.decision })
        : ({ kind: "page", path: list.pipPath } as const)
    }))
  ];
  return targets.flatMap((target) =>
    input.locales.map((locale) => {
      const url = new URL(target.pip, input.base);
      if (locale === "cy") url.searchParams.set("lng", "cy");
      return { ...target, locale, url: url.toString() };
    })
  );
}

// Requests every target, a few at a time, and judges where each landed
export async function checkUrls(targets: UrlTarget[], options: CheckOptions): Promise<UrlCheckSummary> {
  const results: UrlResult[] = new Array(targets.length);
  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const index = next++;
      const target = targets[index];
      const cookies = options.cookiesFor(target);
      if (cookies === null) {
        results[index] = { ...describe(target), verdict: "not-checked", detail: `no CaTH sign-in for ${target.viewAs}`, hops: [] };
      } else {
        results[index] = judgeUrl(target, await follow(target.url, cookies, options.fetch ?? fetch));
      }
      options.onChecked?.(results.filter(Boolean).length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(options.concurrency ?? 6, targets.length) }, worker));
  const count = (verdict: UrlVerdict) => results.filter((r) => r.verdict === verdict).length;
  return {
    results,
    totals: {
      urls: results.length,
      serves: count("serves"),
      redirects: count("redirects"),
      explained: count("explained"),
      mismatch: count("mismatch"),
      notChecked: count("not-checked")
    }
  };
}

// The verdict on one URL, from the responses it got. A pass serves the expected page at the same
// address, or reaches it by permanent redirects that keep the query; anything else is a mismatch
// unless the route map explains it.
export function judgeUrl(target: UrlTarget, hops: Hop[]): UrlResult {
  const base = { ...describe(target), hops };
  const last = hops.at(-1);
  if (!last) return { ...base, verdict: "mismatch", detail: "no response" };
  if (last.error) return { ...base, verdict: "mismatch", detail: last.error };
  const landed = new URL(last.url);
  const expect = target.expect;
  const redirects = hops.slice(0, -1);
  const mismatch = (detail: string): UrlResult => ({ ...base, landed: landed.pathname, verdict: "mismatch", detail });

  if (expect.kind === "missing") return mismatch(expect.reason);
  if (expect.kind === "explained") {
    const statusOk = expect.status === undefined || last.status === expect.status;
    const pathOk = expect.path === undefined || landed.pathname === expect.path;
    return statusOk && pathOk
      ? { ...base, landed: landed.pathname, verdict: "explained", detail: expect.reason }
      : mismatch(`expected ${[expect.status, expect.path].filter(Boolean).join(" at ")} (${expect.reason}), got ${last.status} at ${landed.pathname}`);
  }
  if (expect.kind === "exists") {
    const first = hops[0];
    if (first.status === 404) return mismatch("CaTH has no route at this address (404)");
    if (first.status >= 500) return mismatch(`CaTH answered ${first.status}`);
    return { ...base, landed: landed.pathname, verdict: "serves", detail: redirects.length ? `out of its journey, redirects to ${landed.pathname}` : "" };
  }
  // A page CaTH dropped only has to send the user on: where its target sends them next is that page's business
  if (expect.kind === "redirect") {
    const first = hops[0];
    if (!first.location) return mismatch(`answered ${first.status} instead of redirecting to ${expect.path}`);
    const to = new URL(first.location, first.url);
    if (to.pathname !== expect.path) return mismatch(`redirects to ${to.pathname}, expected ${expect.path}`);
    if (!PERMANENT.has(first.status)) return mismatch(`redirects with ${first.status}, not permanently (301)`);
    const dropped = [...new URL(target.url).searchParams.keys()].filter((name) => !to.searchParams.has(name));
    if (dropped.length) return mismatch(`the redirect drops ${dropped.join(", ")} from the query`);
    return { ...base, landed: to.pathname, verdict: "redirects", detail: "" };
  }
  if (last.status >= 400) return mismatch(`CaTH answered ${last.status}${redirects.length ? ` at ${landed.pathname}` : ""}`);
  if (landed.pathname !== expect.path) return mismatch(`landed on ${landed.pathname}, expected ${expect.path}`);
  const temporary = redirects.find((hop) => !PERMANENT.has(hop.status));
  if (temporary) return mismatch(`redirects with ${temporary.status}, not permanently (301)`);
  const requested = new URL(target.url);
  const dropped = [...requested.searchParams.keys()].filter((name) => !landed.searchParams.has(name));
  if (dropped.length) return mismatch(`the redirect drops ${dropped.join(", ")} from the query`);
  if (target.locale === "cy" && last.lang && last.lang !== "cy") return mismatch(`not shown in Welsh (lang="${last.lang}")`);
  return { ...base, landed: landed.pathname, verdict: redirects.length ? "redirects" : "serves", detail: "" };
}

// Each response from the URL to where it ends, a redirect at a time
async function follow(url: string, cookies: string, fetchImpl: typeof fetch): Promise<Hop[]> {
  const hops: Hop[] = [];
  let current = url;
  for (let i = 0; i <= MAX_HOPS; i++) {
    try {
      const response = await fetchImpl(current, { redirect: "manual", headers: cookies ? { cookie: cookies } : {} });
      const location = response.headers.get("location");
      const isRedirect = response.status >= 300 && response.status < 400 && location;
      const body = isRedirect ? "" : await response.text();
      hops.push({ url: current, status: response.status, ...(isRedirect ? { location } : { lang: body.match(/<html[^>]*\blang="([^"]+)"/i)?.[1] }) });
      if (!isRedirect) return hops;
      current = new URL(location, current).toString();
    } catch (error) {
      hops.push({ url: current, status: 0, error: `could not request it: ${(error as Error).message}` });
      return hops;
    }
  }
  hops.push({ url: current, status: 0, error: `more than ${MAX_HOPS} redirects` });
  return hops;
}

function describe(target: UrlTarget): Omit<UrlResult, "verdict" | "detail" | "hops"> {
  return { id: target.id, kind: target.kind, pip: target.pip, locale: target.locale, viewAs: target.viewAs };
}

export type UrlVerdict = "serves" | "redirects" | "explained" | "mismatch" | "not-checked";

export type Expectation =
  | { kind: "page"; path: string }
  | { kind: "redirect"; path: string }
  | { kind: "exists" }
  | { kind: "missing"; reason: string }
  | { kind: "explained"; status?: number; path?: string; reason: string };

// The route-map fields a URL check reads
export interface UrlRouteEntry {
  pip: string;
  cath: string | null;
  pipCategory?: string;
  pipRole: string | null;
  decision?: "build" | "drop";
  redirectTo?: string;
  reason?: string;
  // An answer other than the page, and why it is right
  urlExpect?: { status?: number; path?: string; reason: string };
}

export interface UrlTarget {
  id: string;
  kind: "page" | "list";
  // pip's path and query, with CaTH's ids
  pip: string;
  url: string;
  locale: "en" | "cy";
  viewAs: string | null;
  expect: Expectation;
}

export interface UrlTargetInput {
  base: string;
  locales: ("en" | "cy")[];
  routes: UrlRouteEntry[];
  // The URL pip's baseline captured each page at, by page id
  pageUrls: Map<string, string>;
  lists: { id: string; pipPath: string; artefactId: string; viewAs: string | null; decision?: Pick<UrlRouteEntry, "decision" | "redirectTo" | "reason"> }[];
  // pip id -> CaTH id
  ids: Map<string, string>;
}

export interface Hop {
  url: string;
  status: number;
  location?: string;
  lang?: string;
  error?: string;
}

export interface UrlResult {
  id: string;
  kind: "page" | "list";
  pip: string;
  locale: "en" | "cy";
  viewAs: string | null;
  landed?: string;
  verdict: UrlVerdict;
  detail: string;
  hops: Hop[];
}

export interface UrlCheckSummary {
  results: UrlResult[];
  totals: { urls: number; serves: number; redirects: number; explained: number; mismatch: number; notChecked: number };
}

interface CheckOptions {
  // The Cookie header to send as the target's user; null where there is no sign-in for them
  cookiesFor: (target: UrlTarget) => string | null;
  fetch?: typeof fetch;
  concurrency?: number;
  onChecked?: (done: number) => void;
}
