import { describe, expect, it } from "vitest";
import type { FixRecord, TargetOutcome } from "../fix-pr.js";
import type { Catalogue, FixTarget } from "../fix-targets.js";
import { describeListTypeFix } from "./list-type-fix.js";

const RUN_ID = "2026-12-16T10-12-03-123Z-a1b2c3";
const NOW = new Date("2026-12-16T12:00:00Z");
const catalogue: Catalogue = {
  publications: [
    { id: "sjp-public-list", listType: "SJP_PUBLIC_LIST", cathListType: null, paths: { pip: "/sjp", cath: "/sjp" } },
    { id: "sjp-public-list-full", listType: "SJP_PUBLIC_LIST", cathListType: null, paths: { pip: "/sjp", cath: "/sjp" } },
    { id: "civil-daily-cause-list", listType: "CIVIL_DAILY_CAUSE_LIST", cathListType: null, paths: { pip: "/civil", cath: "/civil" } }
  ] as Catalogue["publications"],
  routes: []
};
const listType: FixTarget = {
  id: "SJP_PUBLIC_LIST",
  kind: "list-type",
  label: "SJP_PUBLIC_LIST",
  locales: ["cy", "en"],
  findings: [
    { id: "f-1", area: "lists", category: "text", change: "changed", detail: "Hearing date", pages: ["sjp-public-list cy", "sjp-public-list en"] },
    { id: "f-2", area: "lists", category: "accessibility", change: "new", detail: "color-contrast", wcag: "1.4.3", pages: ["sjp-public-list-full en"] }
  ]
};
const shared: FixTarget = {
  id: "shared",
  kind: "shared",
  label: "Shared",
  locales: ["en"],
  findings: [
    { id: "f-3", area: "lists", category: "link", change: "missing", detail: "Cookies", pages: ["sjp-public-list@VERIFIED en", "civil-daily-cause-list en"] },
    { id: "f-4", area: "pages", category: "text", change: "changed", detail: "Footer", pages: ["page--home en", "civil-daily-cause-list en"] }
  ]
};

function describeWith(outcome?: TargetOutcome, publicationId = "sjp-public-list") {
  const record: FixRecord | null = outcome ? { runId: RUN_ID, updatedAt: "t", targets: { SJP_PUBLIC_LIST: outcome } } : null;
  return describeListTypeFix({ runId: RUN_ID, publicationId, catalogue, targets: [shared, listType], record, now: NOW });
}

describe("describeListTypeFix", () => {
  it("should list the list type's own differences, in English first, and count those it shares", () => {
    // Act
    const fix = describeWith();

    // Assert
    expect(fix).toEqual({
      runId: RUN_ID,
      publicationId: "sjp-public-list",
      listType: "SJP_PUBLIC_LIST",
      differences: [
        { id: "f-1", asked: true, what: "Text changed", detail: "Hearing date", languages: "English, Welsh" },
        { id: "f-2", asked: true, what: "Accessibility new", detail: "color-contrast (WCAG 1.4.3)", languages: "English" }
      ],
      sharedCount: 1,
      status: null,
      startable: true
    });
  });

  it("should be the same fix on every page of the list type", () => {
    // Act
    const fix = describeWith(undefined, "sjp-public-list-full");

    // Assert
    expect(fix?.listType).toBe("SJP_PUBLIC_LIST");
    expect(fix?.differences).toHaveLength(2);
  });

  it("should be null for a list type with no differences of its own, or a page that is not a list type's", () => {
    // Act
    const noDifferences = describeWith(undefined, "civil-daily-cause-list");
    const unknown = describeWith(undefined, "not-a-fixture");

    // Assert
    expect(noDifferences).toBeNull();
    expect(unknown).toBeNull();
  });

  it("should link an open pull request and not offer the fix again", () => {
    // Act
    const fix = describeWith({
      outcome: "pr",
      pr: { number: 7, url: "https://github.com/hmcts/cath-service/pull/7" },
      with: ["SJP_PRESS_LIST"],
      workflowUrl: "w",
      at: "t"
    });

    // Assert
    expect(fix?.status).toEqual({
      text: "Draft pull request",
      colour: "blue",
      note: "Open for review. It also covers SJP_PRESS_LIST.",
      link: { href: "https://github.com/hmcts/cath-service/pull/7", text: "Pull request #7" }
    });
    expect(fix?.startable).toBe(false);
  });

  it("should offer the fix again once it failed", () => {
    // Act
    const fix = describeWith({ outcome: "failed", workflowUrl: "https://github.com/hmcts/cath-service/actions/runs/1", at: "t" });

    // Assert
    expect(fix?.status?.text).toBe("Fix failed");
    expect(fix?.status?.link?.href).toBe("https://github.com/hmcts/cath-service/actions/runs/1");
    expect(fix?.startable).toBe(true);
  });

  it("should not offer a fix that was just asked for, but should after an hour with nothing recorded", () => {
    // Act
    const recent = describeWith({ outcome: "requested", workflowUrl: "w", at: "2026-12-16T11:30:00Z" });
    const stale = describeWith({ outcome: "requested", workflowUrl: "w", at: "2026-12-16T10:30:00Z" });

    // Assert
    expect(recent?.status?.text).toBe("Being drafted");
    expect(recent?.startable).toBe(false);
    expect(stale?.startable).toBe(true);
  });

  it("should mark the differences a started fix was not asked to take on", () => {
    // Act
    const fix = describeWith({ outcome: "requested", workflowUrl: "w", at: "2026-12-16T11:30:00Z", findings: ["f-2"] });

    // Assert
    expect(fix?.differences.map((difference) => [difference.id, difference.asked])).toEqual([
      ["f-1", false],
      ["f-2", true]
    ]);
  });

  it("should ignore a record of another run", () => {
    // Arrange
    const record: FixRecord = { runId: "another", updatedAt: "t", targets: { SJP_PUBLIC_LIST: { outcome: "no-fix", workflowUrl: "w", at: "t" } } };

    // Act
    const fix = describeListTypeFix({ runId: RUN_ID, publicationId: "sjp-public-list", catalogue, targets: [listType], record, now: NOW });

    // Assert
    expect(fix?.status).toBeNull();
    expect(fix?.startable).toBe(true);
  });
});
