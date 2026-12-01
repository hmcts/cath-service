import { describe, expect, it, vi } from "vitest";
import { pageId } from "./scope.js";
import { checkUrls, type Hop, type UrlRouteEntry, type UrlTarget, urlTargets } from "./urls.js";

const BASE = "https://cath.example";

function target(overrides: Partial<UrlTarget> = {}): UrlTarget {
  return {
    id: "page--audit-log-viewer",
    kind: "page",
    pip: "/audit-log-viewer?id=1",
    url: `${BASE}/audit-log-viewer?id=1`,
    locale: "en",
    viewAs: "system-admin",
    expect: { kind: "page", path: "/audit-log-viewer" },
    ...overrides
  };
}

// What a route-map entry expects, for a page the baseline captured
function expectationFor(entry: UrlRouteEntry) {
  return urlTargets({
    base: BASE,
    locales: ["en"],
    routes: [entry],
    pageUrls: new Map([[pageId(entry.pip), `https://pip${entry.pip}`]]),
    lists: [],
    ids: new Map()
  })[0].expect;
}

// The verdict on a target that CaTH answers with these responses, one per request
async function judgeUrl(target: UrlTarget, hops: Hop[]) {
  let call = 0;
  const fetchImpl = vi.fn(async () => {
    const hop = hops[call++];
    return new Response(hop.lang ? `<html lang="${hop.lang}"></html>` : null, { status: hop.status, headers: hop.location ? { location: hop.location } : {} });
  }) as unknown as typeof fetch;
  return (await checkUrls([target], { cookiesFor: () => "", fetch: fetchImpl })).results[0];
}

function served(url: string, lang = "en") {
  return { url, status: 200, lang };
}

function redirect(url: string, location: string, status = 301) {
  return { url, status, location };
}

describe("what a route-map entry expects", () => {
  it("should expect the page at pip's own path", () => {
    expect(expectationFor({ pip: "/audit-log-viewer", cath: "/audit-log-viewer", pipCategory: "signed-in", pipRole: "system-admin" })).toEqual({
      kind: "page",
      path: "/audit-log-viewer"
    });
  });

  it("should expect a redirect for a dropped page with somewhere to go", () => {
    expect(
      expectationFor({ pip: "/bulk", cath: null, pipCategory: "signed-in", pipRole: null, decision: "drop", redirectTo: "/system-admin-dashboard" })
    ).toEqual({ kind: "redirect", path: "/system-admin-dashboard" });
  });

  it("should expect page-not-found for a dropped page with nowhere to go", () => {
    expect(expectationFor({ pip: "/info", cath: null, pipCategory: "public", pipRole: null, decision: "drop", reason: "ops endpoint" })).toEqual({
      kind: "explained",
      status: 404,
      reason: "ops endpoint"
    });
  });

  it("should report a page with no CaTH page and no decision as missing", () => {
    expect(expectationFor({ pip: "/gone", cath: null, pipCategory: "public", pipRole: null }).kind).toBe("missing");
  });

  it("should only expect a journey step's route to exist", () => {
    expect(expectationFor({ pip: "/step", cath: "/step", pipCategory: "journey-step", pipRole: null })).toEqual({ kind: "exists" });
  });

  it("should take the route map's own expectation over the rest", () => {
    expect(
      expectationFor({
        pip: "/not-found",
        cath: null,
        pipCategory: "public",
        pipRole: null,
        decision: "build",
        urlExpect: { status: 404, reason: "is the 404 page" }
      })
    ).toEqual({ kind: "explained", status: 404, path: undefined, reason: "is the 404 page" });
  });
});

describe("urlTargets", () => {
  it("should keep every value of a repeated query parameter", () => {
    const [page] = urlTargets({
      base: BASE,
      locales: ["en"],
      routes: [{ pip: "/audit-log-viewer", cath: "/audit-log-viewer", pipCategory: "signed-in", pipRole: "system-admin" }],
      pageUrls: new Map([["page--audit-log-viewer", "https://pip/audit-log-viewer?actions=A&actions=B"]]),
      lists: [],
      ids: new Map()
    });

    expect(page.url).toBe(`${BASE}/audit-log-viewer?actions=A&actions=B`);
  });

  it("should request pip's path and query with CaTH's ids, in each language", () => {
    const targets = urlTargets({
      base: BASE,
      locales: ["en", "cy"],
      routes: [{ pip: "/media-account-review", cath: "/media-account-review", pipCategory: "signed-in", pipRole: "system-admin" }],
      pageUrls: new Map([["page--media-account-review", "https://localhost:8180/media-account-review?applicantId=pip-1"]]),
      lists: [],
      ids: new Map([["pip-1", "cath-1"]])
    });

    expect(targets.map((t) => t.url)).toEqual([`${BASE}/media-account-review?applicantId=cath-1`, `${BASE}/media-account-review?applicantId=cath-1&lng=cy`]);
    expect(targets[0].pip).toBe("/media-account-review?applicantId=cath-1");
  });

  it("should request a list at pip's list path with its CaTH artefact", () => {
    const [list] = urlTargets({
      base: BASE,
      locales: ["en"],
      routes: [],
      pageUrls: new Map(),
      lists: [{ id: "sscs-midlands", pipPath: "/sscs-midlands-daily-hearing-list", artefactId: "a-1", viewAs: null }],
      ids: new Map()
    });

    expect(list.url).toBe(`${BASE}/sscs-midlands-daily-hearing-list?artefactId=a-1`);
    expect(list.expect).toEqual({ kind: "page", path: "/sscs-midlands-daily-hearing-list" });
  });

  it("should judge a list by its recorded decision where there is one", () => {
    const [list] = urlTargets({
      base: BASE,
      locales: ["en"],
      routes: [],
      pageUrls: new Map(),
      lists: [{ id: "sscs-daily", pipPath: "/sscs-daily-list", artefactId: "a-1", viewAs: null, decision: { decision: "drop", reason: "retired list" } }],
      ids: new Map()
    });

    expect(list.expect).toEqual({ kind: "explained", status: 404, reason: "retired list" });
  });

  it("should only check that a page's route exists when the baseline has no capture of it", () => {
    const [page] = urlTargets({
      base: BASE,
      locales: ["en"],
      routes: [{ pip: "/list-download-files", cath: "/list-download-files", pipCategory: "signed-in", pipRole: "verified-media" }],
      pageUrls: new Map(),
      lists: [],
      ids: new Map()
    });

    expect(page.expect).toEqual({ kind: "exists" });
  });

  it("should fall back to pip's bare path for a route the baseline has no capture of", () => {
    const [step] = urlTargets({
      base: BASE,
      locales: ["en"],
      routes: [{ pip: "/subscription-confirmed", cath: "/subscription-confirmed", pipCategory: "journey-step", pipRole: "verified-media" }],
      pageUrls: new Map(),
      lists: [],
      ids: new Map()
    });

    expect(step.url).toBe(`${BASE}/subscription-confirmed`);
  });
});

describe("judging a URL", () => {
  it("should pass a page served at the same address", async () => {
    const result = await judgeUrl(target(), [served(`${BASE}/audit-log-viewer?id=1`)]);

    expect(result.verdict).toBe("serves");
    expect(result.landed).toBe("/audit-log-viewer");
  });

  it("should pass a permanent redirect that keeps the query", async () => {
    const result = await judgeUrl(target({ expect: { kind: "page", path: "/audit-log-list" } }), [
      redirect(`${BASE}/audit-log-viewer?id=1`, "/audit-log-list?id=1"),
      served(`${BASE}/audit-log-list?id=1`)
    ]);

    expect(result.verdict).toBe("redirects");
  });

  it("should fail a temporary redirect", async () => {
    const result = await judgeUrl(target({ expect: { kind: "page", path: "/audit-log-list" } }), [
      redirect(`${BASE}/audit-log-viewer?id=1`, "/audit-log-list?id=1", 302),
      served(`${BASE}/audit-log-list?id=1`)
    ]);

    expect(result.verdict).toBe("mismatch");
    expect(result.detail).toContain("302");
  });

  it("should fail a redirect that drops the query", async () => {
    const result = await judgeUrl(target({ expect: { kind: "page", path: "/audit-log-list" } }), [
      redirect(`${BASE}/audit-log-viewer?id=1`, "/audit-log-list"),
      served(`${BASE}/audit-log-list`)
    ]);

    expect(result.verdict).toBe("mismatch");
    expect(result.detail).toContain("drops id");
  });

  it("should fail a page that sends the user to sign in", async () => {
    const result = await judgeUrl(target(), [redirect(`${BASE}/audit-log-viewer?id=1`, "/sign-in", 302), served(`${BASE}/sign-in`)]);

    expect(result.verdict).toBe("mismatch");
    expect(result.detail).toBe("landed on /sign-in, expected /audit-log-viewer");
  });

  it("should fail an error answer", async () => {
    const result = await judgeUrl(target(), [{ url: `${BASE}/audit-log-viewer?id=1`, status: 404, lang: "en" }]);

    expect(result.verdict).toBe("mismatch");
    expect(result.detail).toBe("CaTH answered 404");
  });

  it("should fail a Welsh URL shown in English", async () => {
    const result = await judgeUrl(target({ locale: "cy", url: `${BASE}/audit-log-viewer?id=1&lng=cy` }), [
      served(`${BASE}/audit-log-viewer?id=1&lng=cy`, "en")
    ]);

    expect(result.verdict).toBe("mismatch");
    expect(result.detail).toContain("Welsh");
  });

  it("should accept the answer the route map explains", async () => {
    const result = await judgeUrl(target({ expect: { kind: "explained", status: 404, reason: "dropped" } }), [
      { url: `${BASE}/info`, status: 404, lang: "en" }
    ]);

    expect(result.verdict).toBe("explained");
    expect(result.detail).toBe("dropped");
  });

  it("should fail an explained URL that answers otherwise", async () => {
    const result = await judgeUrl(target({ expect: { kind: "explained", status: 404, reason: "dropped" } }), [served(`${BASE}/info`)]);

    expect(result.verdict).toBe("mismatch");
  });

  it("should pass a dropped page that redirects permanently, wherever its target then sends the user", async () => {
    const result = await judgeUrl(target({ url: `${BASE}/summary?userId=1`, expect: { kind: "redirect", path: "/subscriptions" } }), [
      redirect(`${BASE}/summary?userId=1`, "/subscriptions?userId=1"),
      redirect(`${BASE}/subscriptions?userId=1`, "/subscribers", 302),
      served(`${BASE}/subscribers`)
    ]);

    expect(result.verdict).toBe("redirects");
    expect(result.landed).toBe("/subscriptions");
  });

  it("should fail a dropped page that redirects somewhere else", async () => {
    const result = await judgeUrl(target({ url: `${BASE}/summary`, expect: { kind: "redirect", path: "/subscriptions" } }), [
      redirect(`${BASE}/summary`, "/elsewhere"),
      served(`${BASE}/elsewhere`)
    ]);

    expect(result.verdict).toBe("mismatch");
    expect(result.detail).toBe("redirects to /elsewhere, expected /subscriptions");
  });

  it("should fail a dropped page that does not redirect", async () => {
    const result = await judgeUrl(target({ url: `${BASE}/summary`, expect: { kind: "redirect", path: "/subscriptions" } }), [
      { url: `${BASE}/summary`, status: 404 }
    ]);

    expect(result.verdict).toBe("mismatch");
  });

  it("should fail a dropped page whose redirect drops the query", async () => {
    const result = await judgeUrl(target({ url: `${BASE}/summary?userId=1`, expect: { kind: "redirect", path: "/subscriptions" } }), [
      redirect(`${BASE}/summary?userId=1`, "/subscriptions"),
      served(`${BASE}/subscriptions`)
    ]);

    expect(result.detail).toBe("the redirect drops userId from the query");
  });

  it("should pass a journey step whose route exists, wherever it sends the user", async () => {
    const result = await judgeUrl(target({ expect: { kind: "exists" } }), [redirect(`${BASE}/step`, "/start", 302), served(`${BASE}/start`)]);

    expect(result.verdict).toBe("serves");
  });

  it("should fail a journey step with no route", async () => {
    const result = await judgeUrl(target({ expect: { kind: "exists" } }), [{ url: `${BASE}/step`, status: 404 }]);

    expect(result.verdict).toBe("mismatch");
  });

  it("should fail a page CaTH has no decision for", async () => {
    const result = await judgeUrl(target({ expect: { kind: "missing", reason: "no decision" } }), [{ url: `${BASE}/gone`, status: 404 }]);

    expect(result.verdict).toBe("mismatch");
    expect(result.detail).toBe("no decision");
  });
});

describe("checkUrls", () => {
  it("should follow redirects with the user's cookies and total the verdicts", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const address = String(url);
      if (address.endsWith("/old?id=1")) return new Response(null, { status: 301, headers: { location: "/audit-log-viewer?id=1" } });
      return new Response('<html lang="en"><body></body></html>', { status: 200 });
    }) as unknown as typeof fetch;

    const summary = await checkUrls([target({ url: `${BASE}/old?id=1` }), target()], { cookiesFor: () => "session=abc", fetch: fetchImpl });

    expect(summary.totals).toEqual({ urls: 2, serves: 1, redirects: 1, explained: 0, mismatch: 0, notChecked: 0 });
    expect(vi.mocked(fetchImpl).mock.calls[0][1]).toEqual({ redirect: "manual", headers: { cookie: "session=abc" } });
  });

  it("should not check a URL whose user has no sign-in", async () => {
    const summary = await checkUrls([target()], { cookiesFor: () => null, fetch: vi.fn() as unknown as typeof fetch });

    expect(summary.results[0].verdict).toBe("not-checked");
    expect(summary.totals.notChecked).toBe(1);
  });

  it("should report a URL that cannot be requested", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;

    const summary = await checkUrls([target()], { cookiesFor: () => "", fetch: fetchImpl });

    expect(summary.results[0].verdict).toBe("mismatch");
    expect(summary.results[0].detail).toContain("ECONNREFUSED");
  });
});
