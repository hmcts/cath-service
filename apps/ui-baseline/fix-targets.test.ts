import { describe, expect, it } from "vitest";
import type { CompareSummary, PairResult } from "./core/index.js";
import {
  type Catalogue,
  fixGroups,
  fixMarker,
  fixTargets,
  loadCatalogue,
  MAX_TARGETS_TOGETHER,
  onlyFindings,
  SHARED_TARGET,
  selectTargets,
  slug,
  targetsInMarker
} from "./fix-targets.js";

const CATALOGUE: Catalogue = {
  publications: [
    {
      id: "civil-daily",
      listType: "CIVIL_DAILY_CAUSE_LIST",
      cathListType: "CIVIL_DAILY_CAUSE_LIST",
      paths: { pip: "/civil", cath: "/civil-daily-cause-list" }
    },
    { id: "crown-daily", listType: "CROWN_DAILY_LIST", cathListType: null, paths: { pip: "/crown", cath: null } },
    { id: "sjp-press", listType: "SJP_PRESS_LIST", cathListType: "SJP_PRESS_REGISTER", paths: { pip: "/sjp", cath: "/sjp-press" } }
  ],
  routes: [
    { pip: "/search", cath: "/search" },
    { pip: "/summary-of-publications", cath: "/summary-of-publications" }
  ]
};

describe("fixTargets", () => {
  it("should put a finding seen on one list type's pages under that list type, with every page it is on", () => {
    // Arrange
    const lists = summary([
      differs("civil-daily", "en", [{ category: "text", change: "changed", detail: '"Court 1" → "Court one"' }]),
      differs("civil-daily", "cy", [{ category: "text", change: "changed", detail: '"Court 1" → "Court one"' }])
    ]);

    // Act
    const targets = fixTargets({ lists, pages: null }, CATALOGUE);

    // Assert
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ id: "CIVIL_DAILY_CAUSE_LIST", kind: "list-type", locales: ["cy", "en"] });
    expect(targets[0].findings).toHaveLength(1);
    expect(targets[0].findings[0].pages).toEqual(["civil-daily cy", "civil-daily en"]);
  });

  it("should put a finding seen on more than one list type or page in the shared target only", () => {
    // Arrange
    const footer = { category: "link", change: "missing", detail: "Cookies" };
    const lists = summary([
      differs("civil-daily", "en", [footer]),
      differs("crown-daily", "en", [footer, { category: "text", change: "extra", detail: "Crown" }])
    ]);
    const pages = summary([differs("page--search", "en", [footer])]);

    // Act
    const targets = fixTargets({ lists, pages: null }, CATALOGUE);
    const withPages = fixTargets({ lists, pages }, CATALOGUE);

    // Assert
    expect(targets.map((target) => target.id)).toEqual([SHARED_TARGET, "CROWN_DAILY_LIST"]);
    expect(targets[0].findings[0].pages).toEqual(["civil-daily en", "crown-daily en"]);
    expect(targets[1].findings.map((finding) => finding.detail)).toEqual(["Crown"]);
    // The same difference on a page and a list is two findings: they come from different comparisons
    expect(withPages.map((target) => target.id)).toEqual([SHARED_TARGET, "CROWN_DAILY_LIST", "/search"]);
  });

  it("should use CaTH's name for a renamed list type, and pip's where CaTH has none", () => {
    // Arrange
    const lists = summary([differs("sjp-press", "en", [text("a")]), differs("crown-daily", "en", [text("b")])]);

    // Act
    const targets = fixTargets({ lists, pages: null }, CATALOGUE);

    // Assert
    expect(targets.map((target) => target.id)).toEqual(["CROWN_DAILY_LIST", "SJP_PRESS_REGISTER"]);
  });

  it("should put a page under its CaTH route, with a role's view of it under the same route", () => {
    // Arrange
    const pages = summary([differs("page--search", "en", [text("a")]), differs("page--search@media", "en", [text("b")])]);

    // Act
    const targets = fixTargets({ lists: null, pages }, CATALOGUE);

    // Assert
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ id: "/search", kind: "page", paths: { pip: "/search", cath: "/search" } });
    expect(targets[0].findings).toHaveLength(2);
  });

  it("should list list types before other pages, each in name order", () => {
    // Arrange
    const lists = summary([differs("sjp-press", "en", [text("a")]), differs("civil-daily", "en", [text("b")])]);
    const pages = summary([differs("page--summary-of-publications", "en", [text("c")]), differs("page--search", "en", [text("d")])]);

    // Act
    const targets = fixTargets({ lists, pages }, CATALOGUE);

    // Assert
    expect(targets.map((target) => target.id)).toEqual(["CIVIL_DAILY_CAUSE_LIST", "SJP_PRESS_REGISTER", "/search", "/summary-of-publications"]);
  });

  it("should leave out pages that match, findings inherited from pip's accessibility, and pages with nothing left", () => {
    // Arrange
    const lists = summary([
      { ...differs("civil-daily", "en", []), verdict: "match" },
      differs("crown-daily", "en", [{ category: "axe-inherited", change: "kept", detail: "color-contrast" }])
    ]);

    // Act
    const targets = fixTargets({ lists, pages: null }, CATALOGUE);

    // Assert
    expect(targets).toEqual([]);
  });

  it("should include CaTH's own accessibility issues, on compared pages and pages only CaTH has", () => {
    // Arrange
    const issue = { category: "accessibility" as const, change: "violation", detail: "Images must have alternate text (×3)", wcag: "1.1.1" };
    const pages: CompareSummary = {
      ...summary([{ ...differs("page--search", "en", []), verdict: "match", accessibility: [issue] }]),
      targetOnly: [{ id: "page--summary-of-publications", locale: "en", state: "default", accessibility: [issue] }]
    } as CompareSummary;

    // Act
    const targets = fixTargets({ lists: null, pages }, CATALOGUE);

    // Assert
    expect(targets.map((target) => target.id)).toEqual([SHARED_TARGET]);
    expect(targets[0].findings[0]).toMatchObject({ category: "accessibility", detail: "Images must have alternate text", wcag: "1.1.1" });
  });

  it("should give the same finding the same id in another run", () => {
    // Arrange
    const first = summary([differs("civil-daily", "en", [text("a")])]);
    const second = summary([differs("civil-daily", "cy", [text("a")]), differs("civil-daily", "en", [text("a")])]);

    // Act
    const [a] = fixTargets({ lists: first, pages: null }, CATALOGUE);
    const [b] = fixTargets({ lists: second, pages: null }, CATALOGUE);

    // Assert
    expect(a.findings[0].id).toMatch(/^f-[0-9a-f]{10}$/);
    expect(b.findings[0].id).toBe(a.findings[0].id);
  });

  it("should put a capture the catalogue does not know under its own id", () => {
    // Arrange
    const pages = summary([differs("not-found", "en", [text("a")])]);

    // Act
    const targets = fixTargets({ lists: null, pages }, CATALOGUE);

    // Assert
    expect(targets[0]).toMatchObject({ id: "not-found", kind: "page", paths: null });
  });
});

describe("selectTargets", () => {
  const all = fixTargets({ lists: summary([differs("civil-daily", "en", [text("a")]), differs("crown-daily", "en", [text("b")])]), pages: null }, CATALOGUE);

  it("should return every target when none are asked for", () => {
    // Act
    const selected = selectTargets(all, []);

    // Assert
    expect(selected).toBe(all);
  });

  it("should return the targets asked for, in the order asked", () => {
    // Act
    const selected = selectTargets(all, ["CROWN_DAILY_LIST", "CIVIL_DAILY_CAUSE_LIST"]);

    // Assert
    expect(selected.map((target) => target.id)).toEqual(["CROWN_DAILY_LIST", "CIVIL_DAILY_CAUSE_LIST"]);
  });

  it("should throw when a target asked for has no findings in the run", () => {
    // Act & Assert
    expect(() => selectTargets(all, ["CROWN_DAILY_LISTT"])).toThrow(
      /no findings for CROWN_DAILY_LISTT in this run \(it has CIVIL_DAILY_CAUSE_LIST, CROWN_DAILY_LIST\)/
    );
  });
});

describe("onlyFindings", () => {
  const all = fixTargets(
    { lists: summary([differs("civil-daily", "en", [text("a"), text("b")]), differs("crown-daily", "en", [text("c")])]), pages: null },
    CATALOGUE
  );
  const [civil, crown] = all;

  it("should keep every finding when none are given", () => {
    // Act
    const kept = onlyFindings(all, []);

    // Assert
    expect(kept).toBe(all);
  });

  it("should keep only the findings given, and drop a target left with none", () => {
    // Act
    const kept = onlyFindings(all, [civil.findings[1].id]);

    // Assert
    expect(kept).toEqual([{ ...civil, findings: [civil.findings[1]] }]);
    expect(crown.findings).toHaveLength(1);
  });

  it("should throw for a finding the targets do not have", () => {
    // Act & Assert
    expect(() => onlyFindings(all, ["f-0000000000"])).toThrow("no finding f-0000000000 in what was asked for");
  });
});

describe("fixGroups", () => {
  const all = fixTargets(
    {
      lists: summary([
        differs("civil-daily", "en", [text("footer"), text("a")]),
        differs("crown-daily", "en", [text("footer"), text("b")]),
        differs("sjp-press", "en", [text("c")])
      ]),
      pages: summary([differs("page--search", "en", [text("d")])])
    },
    CATALOGUE
  );

  it("should give each target a pull request of its own by default", () => {
    // Act
    const groups = fixGroups(all, false);

    // Assert
    expect(groups.map((group) => group.key)).toEqual(["shared", "civil-daily-cause-list", "crown-daily-list", "sjp-press-register", "search"]);
    expect(groups.every((group) => group.targets.length === 1)).toBe(true);
  });

  it("should put every target but the shared one in one pull request when asked to", () => {
    // Act
    const groups = fixGroups(all, true);

    // Assert
    expect(groups).toHaveLength(2);
    expect(groups[0].targets.map((target) => target.id)).toEqual([SHARED_TARGET]);
    expect(groups[1].targets.map((target) => target.id)).toEqual(["CIVIL_DAILY_CAUSE_LIST", "CROWN_DAILY_LIST", "SJP_PRESS_REGISTER", "/search"]);
    expect(groups[1].key).toMatch(/^group-[0-9a-f]{10}$/);
  });

  it("should give the same combined pull request the same key whatever order its targets were asked in", () => {
    // Arrange
    const reversed = [...all].reverse();

    // Act
    const [, forward] = fixGroups(all, true);
    const [, backward] = fixGroups(reversed, true);

    // Assert
    expect(backward.key).toBe(forward.key);
  });

  it("should not make a combined pull request of one target", () => {
    // Act
    const groups = fixGroups(selectTargets(all, ["/search"]), true);

    // Assert
    expect(groups).toEqual([{ key: "search", targets: [expect.objectContaining({ id: "/search" })] }]);
  });

  it("should throw when more targets are asked to go together than one pull request takes", () => {
    // Arrange
    const many = Array.from({ length: MAX_TARGETS_TOGETHER + 1 }, (_, n) => ({ ...all[1], id: `LIST_${n}` }));

    // Act & Assert
    expect(() => fixGroups(many, true)).toThrow(/11 list types and pages is more than one pull request takes \(10\)/);
  });
});

describe("fixMarker", () => {
  it("should be read back to the targets it names", () => {
    // Arrange
    const body = `Fixes what the check found.\n\n${fixMarker("2026-12-16T10-12-03-a1b2", ["CROWN_DAILY_LIST", "/search"])}\n`;

    // Act
    const targets = targetsInMarker(body);

    // Assert
    expect(targets).toEqual(["CROWN_DAILY_LIST", "/search"]);
  });

  it("should read no targets from a body without a marker", () => {
    // Act & Assert
    expect(targetsInMarker("A pull request")).toEqual([]);
    expect(targetsInMarker(null)).toEqual([]);
  });
});

describe("slug", () => {
  it("should make a branch name segment of a list type or a route", () => {
    // Act & Assert
    expect(slug("CIVIL_DAILY_CAUSE_LIST")).toBe("civil-daily-cause-list");
    expect(slug("/summary-of-publications")).toBe("summary-of-publications");
    expect(slug("/admin/upload-confirmation")).toBe("admin-upload-confirmation");
    expect(slug("/")).toBe("home");
  });
});

describe("loadCatalogue", () => {
  it("should find every list type and route the check captures", async () => {
    // Act
    const catalogue = await loadCatalogue();

    // Assert
    expect(catalogue.publications.length).toBeGreaterThan(0);
    expect(catalogue.routes.length).toBeGreaterThan(0);
    expect(catalogue.publications.every((publication) => publication.id && publication.listType)).toBe(true);
  });
});

function summary(results: PairResult[]): CompareSummary {
  return {
    source: "pip",
    target: "cath",
    comparedAt: "2026-12-16T10:30:00Z",
    patterns: [],
    totals: { pairs: results.length, match: 0, differs: results.length, notCaptured: 0 },
    results
  };
}

function differs(id: string, locale: string, findings: PairResult["findings"]): PairResult {
  return { id, locale, state: "default", verdict: "differs", findings };
}

function text(detail: string) {
  return { category: "text", change: "changed", detail };
}
