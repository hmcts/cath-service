import { describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import { REVERSE_USERS_AREA } from "../reverse-users/area.js";
import { toActiveRunView, toFailureSectionView, toHistoryRow, toLatestRunBanner } from "./run-views.js";

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const STARTED_AT = new Date("2026-12-01T10:00:00Z");

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "REVERSE_USERS",
    mode: "MIGRATE",
    options: { scope: "ALL" },
    status: "FAILED",
    failureReason: "SOURCE_UNAUTHORISED",
    startedAt: STARTED_AT,
    finishedAt: STARTED_AT,
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "USER", sourceTotal: 5, migrated: 2, skipped: 3, failed: 0 },
      { recordType: "SUBSCRIPTION", sourceTotal: 9, migrated: 3, skipped: 4, failed: 2 }
    ],
    skips: [],
    ...overrides
  } as never;
}

describe("run-views", () => {
  it("should build a history row with plain count lines and a link to the area's run page", () => {
    // Act
    const row = toHistoryRow(REVERSE_USERS_AREA, buildRun(), en, "?lng=cy");

    // Assert
    expect(row).toMatchObject({
      usersCounts: ["2 migrated", "3 skipped", "0 failed"],
      subscriptionsCounts: ["3 migrated", "4 skipped", "2 failed"],
      href: `/migration-reverse-users-run/${RUN_ID}?lng=cy`,
      linkLabel: "run started at 1 December 2026 at 10:00",
      optionsText: "All records"
    });
  });

  it("should use the would-migrate wording for a dry run", () => {
    expect(toHistoryRow(REVERSE_USERS_AREA, buildRun({ mode: "DRY_RUN" }), en, "").usersCounts).toEqual(["2 would migrate", "3 skipped", "0 would fail"]);
  });

  it.each([
    { area: "USERS", text: "A migration of users is already in progress", href: `/migration-users-run/${RUN_ID}` },
    { area: "REVERSE_USERS", text: "A migration of users back to OG CaTH is already in progress", href: `/migration-reverse-users-run/${RUN_ID}` },
    { area: "PUBLICATIONS", text: "A migration of publications is already in progress", href: undefined }
  ])("should describe and link an active $area run whichever area's page shows it", ({ area, text, href }) => {
    // Act
    const view = toActiveRunView({ runId: RUN_ID, area, mode: "MIGRATE", startedByEmail: "other@example.com", startedAt: STARTED_AT }, en, "");

    // Assert
    expect(view).toEqual({ text: `${text}, started by other@example.com at 1 December 2026 at 10:00.`, href });
  });

  it("should keep OG CaTH in capitals in the Welsh placeholder", () => {
    expect(
      toActiveRunView({ runId: RUN_ID, area: "REVERSE_USERS", mode: "MIGRATE", startedByEmail: "a@b.c", startedAt: STARTED_AT }, cy, "?lng=cy")
    ).toMatchObject({
      text: expect.stringContaining("users back to OG CaTH"),
      href: `/migration-reverse-users-run/${RUN_ID}?lng=cy`
    });
  });

  it("should have no active run view when nothing is running", () => {
    expect(toActiveRunView(null, en, "")).toBeUndefined();
  });

  it("should show the latest run banner only for a run that failed or completed with errors", () => {
    expect(toLatestRunBanner(REVERSE_USERS_AREA, buildRun(), en, "")).toEqual({
      title: "The latest run needs attention",
      text: "The run started at 1 December 2026 at 10:00 finished as failed. OG CaTH could not be reached: not authorised",
      href: `/migration-reverse-users-run/${RUN_ID}`
    });
    expect(toLatestRunBanner(REVERSE_USERS_AREA, buildRun({ status: "COMPLETED", failureReason: null }), en, "")).toBeUndefined();
    expect(toLatestRunBanner(REVERSE_USERS_AREA, undefined, en, "")).toBeUndefined();
  });

  it("should page a failure section, keeping the reason and language on every link", () => {
    // Act
    const view = toFailureSectionView(
      { reason: "REJECTED_BY_OG_CATH", label: "OG CaTH rejected the record", total: 120, page: 2, totalPages: 3, hasDetail: true, isExpanded: true, rows: [] },
      { runHref: `/migration-reverse-users-run/${RUN_ID}`, lngSuffix: "&lng=cy", m: en }
    );

    // Assert
    expect(view).toMatchObject({
      id: "failures-rejected-by-og-cath",
      summary: "120 records",
      csvHref: `/migration-reverse-users-run/${RUN_ID}/failures?reason=REJECTED_BY_OG_CATH&lng=cy`,
      pagination: {
        previous: { href: `/migration-reverse-users-run/${RUN_ID}?reason=REJECTED_BY_OG_CATH&page=1&lng=cy#failures-rejected-by-og-cath` },
        next: { href: `/migration-reverse-users-run/${RUN_ID}?reason=REJECTED_BY_OG_CATH&page=3&lng=cy#failures-rejected-by-og-cath` }
      }
    });
    expect(view.pagination?.items).toHaveLength(3);
  });

  it("should not page a section that fits on one page", () => {
    expect(
      toFailureSectionView(
        { reason: "WRITE_FAILED", label: "x", total: 1, page: 1, totalPages: 1, hasDetail: false, isExpanded: false, rows: [] },
        { runHref: "/r", lngSuffix: "", m: en }
      ).pagination
    ).toBeUndefined();
  });
});
