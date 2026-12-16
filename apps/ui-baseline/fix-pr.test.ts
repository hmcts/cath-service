import { describe, expect, it } from "vitest";
import { buildFixPr, checkVerdicts, type FixPrInput, mergeFixRecord, type TargetOutcome, verdictCounts } from "./fix-pr.js";
import type { FixFinding, FixTarget } from "./fix-targets.js";
import { targetsInMarker } from "./fix-targets.js";

const FINDINGS: FixFinding[] = [
  { id: "f-1", area: "lists", category: "text", change: "changed", detail: '"Court 1" → "Court one"', pages: ["crown-daily en", "crown-daily cy"] },
  { id: "f-2", area: "lists", category: "heading", change: "level", detail: "h2 → h3", pages: ["crown-daily en"] }
];
const CROWN: FixTarget = { id: "CROWN_DAILY_LIST", kind: "list-type", label: "CROWN_DAILY_LIST", locales: ["cy", "en"], findings: FINDINGS };
const SEARCH: FixTarget = {
  id: "/search",
  kind: "page",
  label: "/search",
  locales: ["en"],
  findings: [{ id: "f-3", area: "pages", category: "link", change: "missing", detail: "Back", pages: ["page--search en"] }]
};

describe("checkVerdicts", () => {
  it("should return the verdicts when there is one for every finding", () => {
    // Arrange
    const written = [
      { id: "f-1", verdict: "fixed", reason: "  Used pip's wording  " },
      { id: "f-2", verdict: "intended", reason: "CaTH's heading order is right" }
    ];

    // Act
    const verdicts = checkVerdicts(FINDINGS, written);

    // Assert
    expect(verdicts).toEqual([
      { id: "f-1", verdict: "fixed", reason: "Used pip's wording" },
      { id: "f-2", verdict: "intended", reason: "CaTH's heading order is right" }
    ]);
  });

  it("should throw naming each finding with no verdict, a second verdict, or one it was not given", () => {
    // Arrange
    const written = [
      { id: "f-1", verdict: "fixed", reason: "a" },
      { id: "f-1", verdict: "intended", reason: "b" },
      { id: "f-9", verdict: "fixed", reason: "c" }
    ];

    // Act & Assert
    expect(() => checkVerdicts(FINDINGS, written)).toThrow(/f-1: given more than one verdict[\s\S]*"f-9" is not a finding it was given[\s\S]*f-2: no verdict/);
  });

  it("should throw for a verdict that is not one of the three, or has no reason", () => {
    // Arrange
    const written = [
      { id: "f-1", verdict: "defect", reason: "a" },
      { id: "f-2", verdict: "fixed", reason: " " }
    ];

    // Act & Assert
    expect(() => checkVerdicts(FINDINGS, written)).toThrow(/f-1: "defect" is not one of fixed, intended, needs-human[\s\S]*f-2: no reason/);
  });

  it("should throw when the file is not a list", () => {
    // Act & Assert
    expect(() => checkVerdicts(FINDINGS, { verdicts: [] })).toThrow(/not a list/);
  });
});

describe("verdictCounts", () => {
  it("should count each verdict", () => {
    // Act
    const counts = verdictCounts([
      { id: "a", verdict: "fixed", reason: "r" },
      { id: "b", verdict: "fixed", reason: "r" },
      { id: "c", verdict: "needs-human", reason: "r" }
    ]);

    // Assert
    expect(counts).toEqual({ fixed: 2, intended: 0, needsHuman: 1 });
  });
});

describe("buildFixPr", () => {
  const input = (overrides: Partial<FixPrInput> = {}): FixPrInput => ({
    runId: "2026-12-16T10-12-03-a1b2",
    runUrl: "https://ui-baseline.example.com/runs/2026-12-16T10-12-03-a1b2",
    workflowRunId: "123",
    workflowUrl: "https://github.com/hmcts/cath-service/actions/runs/123",
    base: "master",
    targets: [CROWN],
    verdicts: [
      { id: "f-1", verdict: "fixed", reason: "Used pip's wording" },
      { id: "f-2", verdict: "needs-human", reason: "Unclear which is right" }
    ],
    evidence: [{ label: "crown-daily (English)", url: "https://raw.example.com/crown-daily-en.png" }],
    ...overrides
  });

  it("should name the list type in the title and give every finding's verdict", () => {
    // Act
    const { title, body } = buildFixPr(input());

    // Assert
    expect(title).toBe("fix(ui-baseline): differences from pip on CROWN_DAILY_LIST");
    expect(body).toContain("✅ 1 fixed · ➖ 0 intended · ⚠️ 1 needs a person");
    expect(body).toContain('| ✅ Fixed | ` text changed: "Court 1" → "Court one" ` | ` crown-daily en `, ` crown-daily cy ` | Used pip\'s wording |');
    expect(body).toContain("| ⚠️ Needs a person |");
    expect(body).toContain("![crown-daily (English)](https://raw.example.com/crown-daily-en.png)");
  });

  it("should carry a marker naming the targets it covers", () => {
    // Act
    const { body } = buildFixPr(input({ targets: [CROWN, SEARCH], verdicts: [...input().verdicts, { id: "f-3", verdict: "fixed", reason: "r" }] }));

    // Assert
    expect(targetsInMarker(body)).toEqual(["CROWN_DAILY_LIST", "/search"]);
  });

  it("should give a combined pull request a section for each target", () => {
    // Act
    const { title, body } = buildFixPr(input({ targets: [CROWN, SEARCH], verdicts: [...input().verdicts, { id: "f-3", verdict: "intended", reason: "r" }] }));

    // Assert
    expect(title).toBe("fix(ui-baseline): differences from pip on CROWN_DAILY_LIST and /search");
    expect(body).toContain("## CROWN_DAILY_LIST");
    expect(body).toContain("## /search");
  });

  it("should point to the shared fix, unless this is it", () => {
    // Arrange
    const shared: FixTarget = { ...CROWN, id: "shared", kind: "shared", label: "Shared by several list types or pages" };

    // Act
    const { body } = buildFixPr(input({ sharedPr: 2140 }));
    const { body: sharedBody } = buildFixPr(input({ sharedPr: 2140, targets: [shared] }));

    // Assert
    expect(body).toContain("fixed in #2140, which should be merged first");
    expect(sharedBody).not.toContain("#2140");
  });

  it("should show finding text and reasons as text, whatever they contain", () => {
    // Arrange
    const hostile: FixTarget = {
      ...CROWN,
      findings: [{ ...FINDINGS[0], detail: "x | `y` <img src=x> @someone\nnext" }, FINDINGS[1]]
    };

    // Act
    const { body } = buildFixPr(
      input({
        targets: [hostile],
        verdicts: [
          { id: "f-1", verdict: "fixed", reason: "see [here](https://evil.example.com) <b>@someone</b> | x" },
          { id: "f-2", verdict: "intended", reason: "r" }
        ]
      })
    );

    // Assert
    expect(body).toContain("`` text changed: x \\| `y` <img src=x> @someone next ``");
    expect(body).toContain("see \\[here\\](https://evil.example.com) &lt;b>@​someone&lt;/b> \\| x");
  });

  it("should leave out the evidence section when there are no images", () => {
    // Act
    const { body } = buildFixPr(input({ evidence: [] }));

    // Assert
    expect(body).not.toContain("## Evidence");
  });
});

describe("mergeFixRecord", () => {
  const outcome = (pr: number): TargetOutcome => ({ outcome: "pr", pr: { number: pr, url: `https://github.com/pr/${pr}` }, workflowUrl: "w", at: "t" });

  it("should replace the targets this dispatch fixed and keep the others", () => {
    // Arrange
    const existing = { runId: "run-1", updatedAt: "earlier", targets: { A: outcome(1), B: outcome(2) } };

    // Act
    const merged = mergeFixRecord(existing, "run-1", { B: outcome(3) }, "now");

    // Assert
    expect(merged).toEqual({ runId: "run-1", updatedAt: "now", targets: { A: outcome(1), B: outcome(3) } });
  });

  it("should start again when there is no record, or the record is another run's", () => {
    // Act
    const fresh = mergeFixRecord(null, "run-1", { A: outcome(1) }, "now");
    const other = mergeFixRecord({ runId: "run-0", updatedAt: "x", targets: { B: outcome(2) } }, "run-1", { A: outcome(1) }, "now");

    // Assert
    expect(fresh.targets).toEqual({ A: outcome(1) });
    expect(other.targets).toEqual({ A: outcome(1) });
  });

  it("should keep the findings ticked for a target when the workflow records its outcome, until it is asked for again", () => {
    // Arrange
    const requested: TargetOutcome = { outcome: "requested", workflowUrl: "w", at: "t", findings: ["f-1"] };

    // Act
    const recorded = mergeFixRecord({ runId: "run-1", updatedAt: "x", targets: { A: requested } }, "run-1", { A: outcome(1) }, "now");
    const askedAgain = mergeFixRecord(recorded, "run-1", { A: { outcome: "requested", workflowUrl: "w", at: "later" } }, "later");

    // Assert
    expect(recorded.targets.A).toEqual({ ...outcome(1), findings: ["f-1"] });
    expect(askedAgain.targets.A).toEqual({ outcome: "requested", workflowUrl: "w", at: "later" });
  });
});
