import fs from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { axeCheck } from "../../utils/axe-helper.js";
import { acquireMigrationLock, releaseMigrationLock } from "../../utils/migration-lock.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { getTestRunStartedAt } from "../../utils/test-prefix.js";
import {
  deleteMigrationTestData,
  type FixtureTargetUser,
  getMigrationFixtureTarget,
  resetMigrationFixtureTarget,
  seedMigrationFixtureAdmin,
  seedReverseMigrationUser,
  waitForNoActiveMigration
} from "../../utils/test-support-api.js";

// Writes only to the in-memory fixture OG CaTH target (libs/migration/src/reverse-users/fixture-target.ts): the web app
// must run with MIGRATION_REVERSE_TARGET=fixture (playwright.config.ts, and preview's helm values). beforeAll refuses
// to go on otherwise, so this spec can never write to a real OG CaTH.
//
// AI CaTH seeds are dated January 2001, a window no other spec uses, so the date-range counts are exact. The fixture's
// OG CaTH seed holds the unchanged and changed users, and two rows for the duplicate user, which CaTH refuses to write;
// the new CFT IDAM user, the new media (PI_AAD) user, the user whose email PIP rejects and the SSO admin are only in
// AI CaTH. The media create needs the running admin's OG CaTH account as requester (hmcts/pip-account-management#653),
// which the journey seeds into the fixture only after showing the run refuse to start without it.
const RUN_TIMEOUT_MS = 90_000;
const PAGE = "/migration-reverse-users";
const FIXTURE_ID = {
  unchanged: "E2E_REVERSE_unchanged",
  changed: "E2E_REVERSE_changed",
  newUser: "E2E_REVERSE_new",
  media: "E2E_REVERSE_media-new",
  duplicate: "E2E_REVERSE_duplicate",
  badEmail: "E2E_REVERSE_bad-email",
  admin: "E2E_REVERSE_sso-admin"
};
// The fixed text PIP's ConditionalEmailValidator gives in ERRORED_ACCOUNTS for a badly formed email
const BAD_EMAIL_ERROR = "Invalid email provided. Should not be null, empty or badly formed.";
const DUPLICATED = "OG CaTH has more than one account for this sign-in";
const UNMAPPED_SEARCH_TYPE = "Subscription type has no equivalent in OG CaTH";
const REJECTED = "OG CaTH rejected the record";

// Cells after the record type: selected in AI CaTH, migrated (or would migrate), skipped, failed. The dry run cannot
// know PIP finds the email badly formed, so it predicts that user as created; the migration shows PIP's rejection.
const DRY_RUN_TALLIES = { user: ["7", "4", "2", "1"], subscription: ["10", "5", "4", "1"] };
const DRY_RUN_SKIP_REASONS: [string, string, string][] = [
  ["Admin account (created by OG CaTH at sign-in)", "1", "1"],
  ["Already in OG CaTH and unchanged", "1", "2"],
  ["User was not migrated", "0", "1"]
];
const MIGRATION_TALLIES = { user: ["7", "3", "2", "2"], subscription: ["10", "4", "5", "1"] };
const MIGRATION_SKIP_REASONS: [string, string, string][] = [
  ["Admin account (created by OG CaTH at sign-in)", "1", "1"],
  ["Already in OG CaTH and unchanged", "1", "2"],
  ["User was not migrated", "0", "2"]
];
// The re-run's dry run still predicts the rejected user as created; its migration is rejected again
const RERUN_DRY_RUN_TALLIES = { user: ["7", "1", "5", "1"], subscription: ["10", "1", "8", "1"] };
const RERUN_TALLIES = { user: ["7", "0", "5", "2"], subscription: ["10", "0", "9", "1"] };

// The dry-run gate matches the options exactly, so a To date unique to this E2E session stops a dry run left by an
// earlier session from satisfying it. Every seed is in January 2001, so the counts do not change.
function sessionRangeEnd(): [string, string, string] {
  const end = new Date(Date.UTC(2001, 1, 1) + (getTestRunStartedAt().getTime() % 300) * 24 * 60 * 60 * 1000);
  return [String(end.getUTCDate()), String(end.getUTCMonth() + 1), String(end.getUTCFullYear())];
}

const RANGE_FROM: [string, string, string] = ["1", "1", "2001"];

// The journey shares the global migration lock with migration-users.spec.ts and waits for several background runs
test.describe.configure({ mode: "serial", timeout: 10 * 60_000 });

test.describe("Migration > Reverse users (including subscriptions)", () => {
  const adminEmail = () => process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!;
  const userIds: Record<keyof typeof FIXTURE_ID, string> = {
    unchanged: "",
    changed: "",
    newUser: "",
    media: "",
    duplicate: "",
    badEmail: "",
    admin: ""
  };

  // Only one migration can run at a time, so this spec and the forward users spec never overlap
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(15 * 60_000);
    await acquireMigrationLock(14 * 60_000);
    const context = await browser.newContext();
    try {
      // Throws unless the target is the fixture: the route is a 404 for any other target
      await getMigrationFixtureTarget(context.request);
      await resetMigrationFixtureTarget(context.request);
    } finally {
      await context.close();
    }

    await deleteMigrationTestData(adminEmail(), getTestRunStartedAt(), "REVERSE_USERS");

    userIds.unchanged = await seedReverseMigrationUser({
      email: "e2e-reverse-unchanged@test.hmcts.net",
      firstName: "Una",
      surname: "Unchanged",
      userProvenance: "CFT_IDAM",
      userProvenanceId: FIXTURE_ID.unchanged,
      createdDate: "2001-01-02T09:00:00Z",
      lastVerifiedDate: "2001-01-02T09:00:00Z",
      lastSignedInDate: "2001-01-10T10:00:00Z",
      listTypeNames: ["CIVIL_DAILY_CAUSE_LIST"],
      listLanguage: ["ENGLISH"],
      subscriptions: [{ searchType: "LOCATION_ID", searchValue: "9002", dateAdded: "2001-01-02T09:00:00Z" }]
    });
    // Signed in later than OG CaTH has, with a list type and a subscription OG CaTH lacks, and a different surname
    userIds.changed = await seedReverseMigrationUser({
      email: "e2e-reverse-changed@test.hmcts.net",
      firstName: "Chris",
      surname: "AiSurname",
      userProvenance: "CFT_IDAM",
      userProvenanceId: FIXTURE_ID.changed,
      createdDate: "2001-01-03T09:00:00Z",
      lastVerifiedDate: "2001-01-03T09:00:00Z",
      lastSignedInDate: "2001-01-20T09:00:00Z",
      listTypeNames: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"],
      listLanguage: ["ENGLISH"],
      subscriptions: [
        { searchType: "LOCATION_ID", searchValue: "9001", dateAdded: "2001-01-03T09:00:00Z" },
        { searchType: "CASE_NUMBER", searchValue: "E2E-REV-CHANGED-001", caseNumber: "E2E-REV-CHANGED-001", dateAdded: "2001-01-20T09:00:00Z" }
      ]
    });
    userIds.newUser = await seedReverseMigrationUser({
      email: "e2e-reverse-new@test.hmcts.net",
      firstName: "Nia",
      surname: "New",
      userProvenance: "CFT_IDAM",
      userProvenanceId: FIXTURE_ID.newUser,
      createdDate: "2001-01-04T09:00:00Z",
      lastVerifiedDate: "2001-01-04T09:00:00Z",
      lastSignedInDate: "2001-01-25T08:00:00Z",
      subscriptions: [
        { searchType: "LOCATION_ID", searchValue: "9001", dateAdded: "2001-01-04T09:00:00Z" },
        { searchType: "CASE_NUMBER", searchValue: "E2E-REV-NEW-001", caseNumber: "E2E-REV-NEW-001", dateAdded: "2001-01-04T09:00:00Z" },
        { searchType: "CASE_ID", searchValue: "E2E-CASE-ID-001", dateAdded: "2001-01-04T09:00:00Z" }
      ]
    });
    // A media user missing from OG CaTH is created like any other. Its list type is one OG CaTH names differently.
    userIds.media = await seedReverseMigrationUser({
      email: "e2e-reverse-media-new@test.hmcts.net",
      firstName: "Mia",
      surname: "Media",
      userProvenance: "PI_AAD",
      userProvenanceId: FIXTURE_ID.media,
      createdDate: "2001-01-06T09:00:00Z",
      lastVerifiedDate: "2001-01-06T09:00:00Z",
      lastSignedInDate: "2001-01-26T08:00:00Z",
      listTypeNames: ["FAMILY_DAILY_CAUSE_LIST"],
      listLanguage: ["ENGLISH"],
      subscriptions: [{ searchType: "LOCATION_ID", searchValue: "9001", dateAdded: "2001-01-06T09:00:00Z" }]
    });
    // OG CaTH has two rows for this sign-in, so CaTH writes nothing for it, in the dry run as well as the migration
    userIds.duplicate = await seedReverseMigrationUser({
      email: "e2e-reverse-duplicate@test.hmcts.net",
      firstName: "Dee",
      surname: "Duplicate",
      userProvenance: "CFT_IDAM",
      userProvenanceId: FIXTURE_ID.duplicate,
      createdDate: "2001-01-07T09:00:00Z",
      lastVerifiedDate: "2001-01-07T09:00:00Z",
      subscriptions: [{ searchType: "LOCATION_ID", searchValue: "9001", dateAdded: "2001-01-07T09:00:00Z" }]
    });
    // Missing from OG CaTH, with an email PIP finds badly formed: only the migration's create shows the rejection
    userIds.badEmail = await seedReverseMigrationUser({
      email: "e2e-reverse-bad-email@test",
      firstName: "Bea",
      surname: "BadEmail",
      userProvenance: "CFT_IDAM",
      userProvenanceId: FIXTURE_ID.badEmail,
      createdDate: "2001-01-08T09:00:00Z",
      lastVerifiedDate: "2001-01-08T09:00:00Z",
      subscriptions: [{ searchType: "LOCATION_ID", searchValue: "9001", dateAdded: "2001-01-08T09:00:00Z" }]
    });
    userIds.admin = await seedReverseMigrationUser({
      email: "e2e-reverse-sso-admin@test.hmcts.net",
      firstName: "Sam",
      surname: "Admin",
      userProvenance: "SSO",
      userProvenanceId: FIXTURE_ID.admin,
      role: "SYSTEM_ADMIN",
      createdDate: "2001-01-05T09:00:00Z",
      lastVerifiedDate: "2001-01-05T09:00:00Z",
      subscriptions: [{ searchType: "LOCATION_ID", searchValue: "9001", dateAdded: "2001-01-05T09:00:00Z" }]
    });
  });

  test.afterAll(async ({ browser }) => {
    try {
      await deleteMigrationTestData(adminEmail(), getTestRunStartedAt(), "REVERSE_USERS");
      const context = await browser.newContext();
      try {
        await resetMigrationFixtureTarget(context.request);
      } finally {
        await context.close();
      }
    } finally {
      await releaseMigrationLock();
    }
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/system-admin-dashboard");
    await loginWithSSO(page, adminEmail(), process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
    await page.waitForURL("**/system-admin-dashboard");
  });

  test("system admin dry runs, migrates users back to OG CaTH and re-runs without duplicates @nightly", async ({ page, browser }) => {
    const rangeTo = sessionRangeEnd();

    // Reach the page through the tiles
    await page.locator('a.admin-tile[href="/migration"]').click();
    await page.waitForURL("**/migration");
    await page.locator(`a.admin-tile[href="${PAGE}"]`).click();
    await page.waitForURL(`**${PAGE}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reverse users (including subscriptions)");
    await expect(page.locator("#top-warning")).toContainText("writes users and subscriptions into OG CaTH, which is a live service");

    // Validation: no option chosen, with the error summary linked to the field
    await page.getByRole("button", { name: "Dry run" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText("Select which records you want to migrate");
    await page.locator(".govuk-error-summary").getByRole("link", { name: "Select which records you want to migrate" }).click();
    await expect(page.locator("#scope")).toBeFocused();

    // Validation: From after To
    await page.getByLabel("Records created or changed between dates").check();
    await fillDate(page, "changedFrom", ["2", "1", "2001"]);
    await fillDate(page, "changedTo", ["1", "1", "2001"]);
    await page.getByRole("button", { name: "Dry run" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText(
      "The date records were created or changed from must be the same as or before the date they were created or changed to"
    );
    await expect(page.locator("#changedFrom-day")).toHaveValue("2");
    await expectNoAccessibilityViolations(page);

    // Welsh
    await page.goto(`${PAGE}?lng=cy`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Reverse users (including subscriptions)");
    await expect(page.getByRole("heading", { level: 2, name: "Crynodeb" })).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.goto(`${PAGE}?lng=en`);

    // Start is blocked before any dry run with these options: the reason, a link back, and no Confirm button
    await chooseRange(page, rangeTo);
    await page.getByRole("button", { name: "Start reverse migration" }).click();
    await page.waitForURL("**/migration-reverse-users-confirm");
    await expect(page.locator("#dry-run-needed")).toContainText("You need to run a dry run with these options before you can start the reverse migration.");
    await expect(page.getByRole("button", { name: "Confirm and start reverse migration" })).toHaveCount(0);
    await expect(page.locator("#selection")).toContainText("Users selected in AI CaTH");
    await expectNoAccessibilityViolations(page);
    await page.getByRole("link", { name: "Go back and run a dry run" }).click();
    await page.waitForURL(`**${PAGE}`);

    // The requester check: the media user is missing from OG CaTH, and the signed-in admin has no OG CaTH account yet,
    // so even a dry run stops before anything is written, saying why
    const fixtureBefore = await fixtureUsers(page);
    await startDryRun(page, () => chooseRange(page, rangeTo));
    await expect(page.locator("#run-status")).toContainText("Failed");
    await expect(page.locator("#run-reason")).toHaveText("Your account is not in OG CaTH, or is not an admin there. Sign in to OG CaTH, then run this again.");
    expect(await fixtureUsers(page)).toEqual(fixtureBefore);
    await expectNoAccessibilityViolations(page);

    // Signing in to OG CaTH gives the admin an SSO account there; the fixture is given one the same way
    const adminOgUserId = await seedMigrationFixtureAdmin(page.request);
    const fixtureWithAdmin = await fixtureUsers(page);
    expect(fixtureUser(fixtureWithAdmin, adminOgUserId, "userId")).toMatchObject({ userProvenance: "SSO", roles: "SYSTEM_ADMIN" });

    // Dry run of January 2001: every record is mapped and diffed against the one OG CaTH read, and nothing is written
    await page.goto(PAGE);
    await startDryRun(page, () => chooseRange(page, rangeTo));
    await expect(page.locator("#run-status")).toContainText("Dry run");
    await expect(page.locator("#run-status")).toContainText("Completed with errors");
    await expectTallies(page, DRY_RUN_TALLIES);
    await expectSkipReasons(page, DRY_RUN_SKIP_REASONS);
    await expect(page.locator("#run-failures span[id^='failures-']")).toHaveText([DUPLICATED, UNMAPPED_SEARCH_TYPE]);
    await expect(page.locator("#run-failures")).not.toContainText("@test.hmcts.net");
    expect(await fixtureUsers(page)).toEqual(fixtureWithAdmin);
    await expectNoAccessibilityViolations(page);

    // The warning page: live counts, the dry run's figure and the warning text
    await page.goto(PAGE);
    await chooseRange(page, rangeTo);
    await page.getByRole("button", { name: "Start reverse migration" }).click();
    await page.waitForURL("**/migration-reverse-users-confirm");
    expect(await summaryValue(page, "Users selected in AI CaTH", "#selection")).toBe("7");
    expect(await summaryValue(page, "Subscriptions selected in AI CaTH", "#selection")).toBe("10");
    const wouldWrite = await summaryValue(page, "Would be written to OG CaTH", "#selection");
    expect(wouldWrite).toMatch(/^4 users and 5 subscriptions, from the dry run at /);
    expect(wouldWrite).toContain(`by ${adminEmail()}`);
    await expect(page.locator("#confirm-warning")).toContainText("Nothing is deleted.");
    await expectNoAccessibilityViolations(page);
    await page.goto("/migration-reverse-users-confirm?lng=cy");
    await expect(page.getByRole("button", { name: "Canslo" })).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.goto("/migration-reverse-users-confirm?lng=en");

    // Migrate: the new users are created (the media user through the admin), the changed one updated, the unchanged
    // one and the admin skipped, the duplicate refused by CaTH, and the bad email rejected by OG CaTH
    await confirmWhenLockIsFree(page);
    await expect(page.locator("#run-status")).toContainText("Completed with errors");
    await expectTallies(page, MIGRATION_TALLIES);
    await expectSkipReasons(page, MIGRATION_SKIP_REASONS);
    await expect(page.locator("#run-failures span[id^='failures-']")).toHaveText([DUPLICATED, UNMAPPED_SEARCH_TYPE, REJECTED]);
    await page
      .locator("#run-failures")
      .getByRole("button", { name: new RegExp(REJECTED) })
      .click();
    const rejectedTable = page.locator("#failures-rejected-by-og-cath-table");
    await expect(rejectedTable.locator("thead th")).toHaveText(["AI CaTH user ID", "Record type", "Search type", "Search value", "Detail"]);
    await expect(rejectedTable.locator("tbody tr td")).toHaveText([userIds.badEmail, "User", "", "", BAD_EMAIL_ERROR]);
    await expect(page.locator("#run-failures")).not.toContainText("e2e-reverse-bad-email@test");
    await expectNoAccessibilityViolations(page);

    const sectionDownloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: /^Download these failures as CSV\s*: OG CaTH rejected the record$/ }).click();
    const sectionDownload = await sectionDownloadPromise;
    expect(sectionDownload.suggestedFilename()).toMatch(/^migration-reverse-users-[0-9a-f-]{36}-rejected_by_og_cath\.csv$/);
    expect((await fs.readFile(await sectionDownload.path(), "utf8")).split(/\r?\n/).filter(Boolean)).toEqual([
      "AI CaTH user ID,Record type,Search type,Search value,Reason,Detail",
      // The detail contains commas, so the CSV quotes it
      `${userIds.badEmail},User,,,${REJECTED},"${BAD_EMAIL_ERROR}"`
    ]);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download all failures as CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^migration-reverse-users-[0-9a-f-]{36}\.csv$/);
    const csv = await fs.readFile(await download.path(), "utf8");
    expect(csv.split(/\r?\n/)[0]).toBe("AI CaTH user ID,Record type,Search type,Search value,Reason,Detail");
    expect(csv).toContain(`CASE_ID,E2E-CASE-ID-001,${UNMAPPED_SEARCH_TYPE}`);
    expect(csv).toContain(`${userIds.duplicate},User,,,${DUPLICATED}`);
    expect(csv).not.toContain("@test.hmcts.net");

    // OG CaTH now has the new users, with IDs and created dates of its own, AI CaTH's sign-in dates and their
    // subscriptions, and the media user's list type under OG CaTH's name. The changed user got its later sign-in date,
    // the list-type union and the missing subscription, and kept its OG CaTH surname, as one account. The duplicate's
    // rows are untouched, and the rejected user is not there.
    const afterMigration = await fixtureUsers(page);
    const created = fixtureUser(afterMigration, FIXTURE_ID.newUser);
    expect(created.userId).not.toBe(userIds.newUser);
    expect(created.roles).toBe("VERIFIED");
    expect(created.createdDate).not.toBe("2001-01-04T09:00:00Z");
    expect(created.lastSignedInDate).toBe("2001-01-25T08:00:00Z");
    expect(subscriptionKeys(created)).toEqual(["CASE_NUMBER:E2E-REV-NEW-001", "LOCATION_ID:9001"]);
    const media = fixtureUser(afterMigration, FIXTURE_ID.media);
    expect(media.userProvenance).toBe("PI_AAD");
    expect(media.lastSignedInDate).toBe("2001-01-26T08:00:00Z");
    // AI CaTH's verified date, not add/pi's now, so the media user gets no fresh verification period
    expect(media.lastVerifiedDate).toBe("2001-01-06T09:00:00Z");
    expect(media.subscriptionListType).toEqual({ listType: ["FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });
    expect(subscriptionKeys(media)).toEqual(["LOCATION_ID:9001"]);
    expect(afterMigration.filter((user) => user.provenanceUserId === FIXTURE_ID.changed)).toHaveLength(1);
    const changed = fixtureUser(afterMigration, FIXTURE_ID.changed);
    expect(changed.lastSignedInDate).toBe("2001-01-20T09:00:00Z");
    expect(changed.surname).toBe("OgSurname");
    expect(changed.subscriptionListType?.listType).toEqual(["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"]);
    expect(subscriptionKeys(changed)).toEqual(["CASE_NUMBER:E2E-REV-CHANGED-001", "LOCATION_ID:9001"]);
    expect(afterMigration.filter((user) => user.provenanceUserId === FIXTURE_ID.duplicate).map(subscriptionKeys)).toEqual([[], []]);
    expect(afterMigration.find((user) => user.provenanceUserId === FIXTURE_ID.badEmail)).toBeUndefined();
    expect(afterMigration.find((user) => user.provenanceUserId === FIXTURE_ID.admin)).toBeUndefined();

    // A re-run needs a fresh dry run, because a reverse migration has started since the last one
    await page.goto(PAGE);
    await chooseRange(page, rangeTo);
    await page.getByRole("button", { name: "Start reverse migration" }).click();
    await page.waitForURL("**/migration-reverse-users-confirm");
    await expect(page.locator("#dry-run-needed")).toContainText("A reverse migration has started since the dry run with these options.");
    await expectNoAccessibilityViolations(page);
    await page.goto(PAGE);
    await startDryRun(page, () => chooseRange(page, rangeTo));
    await expectTallies(page, RERUN_DRY_RUN_TALLIES);

    // Running it again writes nothing new and creates no duplicates in OG CaTH
    await page.goto(PAGE);
    await chooseRange(page, rangeTo);
    await page.getByRole("button", { name: "Start reverse migration" }).click();
    await page.waitForURL("**/migration-reverse-users-confirm");
    await confirmWhenLockIsFree(page);
    await expectTallies(page, RERUN_TALLIES);
    await expectSkipReasons(page, [
      ["Admin account (created by OG CaTH at sign-in)", "1", "1"],
      ["Already in OG CaTH and unchanged", "4", "6"],
      ["User was not migrated", "0", "2"]
    ]);
    const afterRerun = await fixtureUsers(page);
    expect(afterRerun.filter((user) => user.provenanceUserId === FIXTURE_ID.newUser)).toHaveLength(1);
    expect(afterRerun.filter((user) => user.provenanceUserId === FIXTURE_ID.media)).toHaveLength(1);
    expect(afterRerun.map((user) => [user.provenanceUserId, subscriptionKeys(user)])).toEqual(
      afterMigration.map((user) => [user.provenanceUserId, subscriptionKeys(user)])
    );

    // A dry run of all records gives the summary panel its figure; other specs' users are in it too, so only its shape
    await page.goto(PAGE);
    await startDryRun(page, () => page.getByLabel("All records").check());
    await page.goto(PAGE);
    const missingOrDifferent = await summaryValue(page, "Missing from OG CaTH or different");
    expect(missingOrDifferent).toMatch(/^\d+ users? and \d+ subscriptions?, from the dry run of all records at .+ by /);
    expect(missingOrDifferent).toContain(adminEmail());
    expect(await summaryValue(page, "Last reverse migration")).toContain("(Completed with errors)");

    // Run history and the audit log
    const historyRows = page.locator("#run-history tbody tr");
    await expect(historyRows.nth(0).locator("td").nth(1).locator(".govuk-tag--grey")).toHaveText("Dry run");
    await expect(historyRows.nth(1)).toContainText("Migration");
    await page.goto(`/audit-log-list?email=${encodeURIComponent(adminEmail())}`);
    await expect(page.locator("table.govuk-table")).toContainText("Reverse Migrate Users Run Finished");
    await expect(page.locator("table.govuk-table")).toContainText("Reverse Migrate Users Dry Run");
    await expect(page.locator("table.govuk-table").getByText("Reverse Migrate Users", { exact: true }).first()).toBeVisible();

    // Other roles cannot use the page
    const internalAdminContext = await browser.newContext();
    const internalAdminPage = await internalAdminContext.newPage();
    try {
      await internalAdminPage.goto("/admin-dashboard");
      await loginWithSSO(internalAdminPage, process.env.SSO_TEST_LOCAL_ADMIN_EMAIL!, process.env.SSO_TEST_LOCAL_ADMIN_PASSWORD!);
      await internalAdminPage.waitForURL("**/admin-dashboard");
      await internalAdminPage.goto(PAGE);
      await internalAdminPage.waitForURL("**/admin-dashboard");
      await expect(internalAdminPage.getByRole("heading", { level: 1 })).not.toHaveText("Reverse users (including subscriptions)");
    } finally {
      await internalAdminContext.close();
    }
  });
});

async function chooseRange(page: Page, rangeTo: [string, string, string]) {
  await page.getByLabel("Records created or changed between dates").check();
  await fillDate(page, "changedFrom", RANGE_FROM);
  await fillDate(page, "changedTo", rangeTo);
}

async function fillDate(page: Page, field: string, [day, month, year]: [string, string, string]) {
  await page.locator(`#${field}-day`).fill(day);
  await page.locator(`#${field}-month`).fill(month);
  await page.locator(`#${field}-year`).fill(year);
}

// The forward users spec may hold the global lock, in which case the page comes back with the in-progress inset
async function startDryRun(page: Page, chooseOptions: () => Promise<void>) {
  await expect(async () => {
    await waitForNoActiveMigration(page, PAGE);
    await chooseOptions();
    await page.getByRole("button", { name: "Dry run" }).click();
    await page.waitForURL(/\/migration-reverse-users-run\/[0-9a-f-]{36}$/, { timeout: 5_000 });
  }).toPass({ timeout: 3 * 60_000 });
  await waitForRunToFinish(page);
}

async function confirmWhenLockIsFree(page: Page) {
  await page.getByRole("button", { name: "Confirm and start reverse migration" }).click();
  await page.waitForURL(/\/migration-reverse-users(-run\/[0-9a-f-]{36})?$/);
  if (!/-run\//.test(page.url())) {
    throw new Error("The reverse migration did not start: another migration held the lock");
  }
  await waitForRunToFinish(page);
}

// The run page has no meta refresh (WCAG 2.2.1), so poll by following its Refresh link
async function waitForRunToFinish(page: Page) {
  await expect(async () => {
    const refresh = page.locator("#refresh-link");
    if (await refresh.isVisible()) {
      await refresh.click();
    }
    await expect(page.locator("#run-status")).not.toContainText("In progress", { timeout: 1_000 });
  }).toPass({ timeout: RUN_TIMEOUT_MS });
}

async function expectTallies(page: Page, expected: { user: string[]; subscription: string[] }) {
  const rows = page.locator("#run-tallies tbody tr");
  await expect(rows.nth(0).locator("td")).toHaveText(expected.user);
  await expect(rows.nth(1).locator("td")).toHaveText(expected.subscription);
}

async function expectSkipReasons(page: Page, expected: [reason: string, users: string, subscriptions: string][]) {
  const table = page.getByRole("table", { name: "Why records were skipped" });
  await expect(table.locator("tbody tr th")).toHaveText(expected.map(([reason]) => reason));
  await expect(table.locator("tbody tr td")).toHaveText(expected.flatMap(([, users, subscriptions]) => [users, subscriptions]));
}

async function summaryValue(page: Page, key: string, list = "#migration-summary"): Promise<string> {
  const row = page.locator(`${list} .govuk-summary-list__row`).filter({ has: page.locator(".govuk-summary-list__key", { hasText: key }) });
  return (await row.locator(".govuk-summary-list__value").innerText()).trim();
}

async function fixtureUsers(page: Page): Promise<FixtureTargetUser[]> {
  return (await getMigrationFixtureTarget(page.request)).users;
}

function fixtureUser(users: FixtureTargetUser[], id: string, key: "provenanceUserId" | "userId" = "provenanceUserId"): FixtureTargetUser {
  const user = users.find((candidate) => candidate[key] === id);
  if (!user) throw new Error(`The fixture OG CaTH target has no user ${id}`);
  return user;
}

function subscriptionKeys(user: FixtureTargetUser): string[] {
  return user.subscriptions.map((subscription) => `${subscription.searchType}:${subscription.searchValue}`).sort();
}

// GOV.UK Frontend's Radios script sets aria-expanded on a radio that controls a conditional reveal
// (govuk-frontend/dist/govuk/components/radios/radios.mjs), which axe reports as aria-allowed-attr. Only that
// known third-party case is ignored; any other aria-allowed-attr node still fails.
const CONDITIONAL_RADIO = /^<input class="govuk-radios__input"[^>]*aria-controls="conditional-[^"]+"[^>]*aria-expanded="(true|false)"/;

async function expectNoAccessibilityViolations(page: Page) {
  const results = await axeCheck(page).analyze();
  const violations = results.violations.filter(
    (violation) => !(violation.id === "aria-allowed-attr" && violation.nodes.every((node) => CONDITIONAL_RADIO.test(node.html)))
  );
  expect(violations).toEqual([]);
}
