# Code Review: Issue #1921

## Summary

This is a small template-only change. The observe-hearing guidance link on the AST, CIC and PHT list pages now has `target="_blank" rel="noopener noreferrer"`, and the link text includes `{{ opensInNewTab }}`. PHT also gains the "For more information, please visit" prefix (new `importantInformationLinkPrefix` key in en/cy, with the Welsh string reused from AST/CIC) and the trailing full stop. This matches the plan's resolved decision.

AST and CIC each get two new template tests (en and cy). PHT gets a new template test file with baseline coverage plus en/cy new-tab tests.

Changed files:
- `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk:43`
- `apps/web/src/pages/(list-types)/cic-weekly-hearing-list/cic-weekly-hearing-list.njk:40`
- `apps/web/src/pages/(list-types)/pht-weekly-hearing-list/pht-weekly-hearing-list.njk:25-26`
- `libs/list-types/pht-weekly-hearing-list/src/locales/en.ts:13`, `cy.ts:14`
- `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk.test.ts:176-198`
- `apps/web/src/pages/(list-types)/cic-weekly-hearing-list/cic-weekly-hearing-list.njk.test.ts:155-177`
- `apps/web/src/pages/(list-types)/pht-weekly-hearing-list/pht-weekly-hearing-list.njk.test.ts` (new, untracked)

Runtime wiring checked: `opensInNewTab` is defined in `libs/web-core/src/locales/en.ts:5` and `cy.ts:5`. It is merged into `res.locals` by `libs/web-core/src/middleware/i18n/locale-middleware.ts:72`, so the controllers need no change.

## 🚨 CRITICAL Issues

None.

## ⚠️ HIGH PRIORITY Issues

None.

## 💡 SUGGESTIONS

1. **The tests hardcode the new-tab strings instead of using the web-core locale** (all three test files, for example `pht-weekly-hearing-list.njk.test.ts:128,221`)
   - **Impact:** Low. The tests prove that the template renders whatever `opensInNewTab` it is given, which is the template's job. They do not prove that the strings match the real web-core translation. If the web-core string were renamed or removed, these tests would still pass. This is the same as the SCCO pattern the plan chose, so it is consistent.
   - **Fix (optional):** import the web-core `en`/`cy` locales (if they are exported) and pass `opensInNewTab: webCoreEn.opensInNewTab`. Leaving it as is is also acceptable.

2. **The older AST and CIC guidance-link tests now overlap the new ones** (`ast-daily-hearing-list.njk.test.ts:167-174`, and the equivalent block in the CIC file just before line 155)
   - **Impact:** Minor duplication. The older `toContain(linkText)` test is fully covered by the stricter new test.
   - **Fix (optional):** fold the old test into the new English test, or delete it.

3. **The en/cy test pairs are near-identical** (each test file has two blocks that differ only by locale and string)
   - **Impact:** Maintainability only.
   - **Fix (optional):** use `it.each([[en, "(opens in new tab)"], [cy, "(yn agor mewn tab newydd)"]])`. The current explicit form is readable and matches SCCO, so this is not required.

4. **Content style: "please visit"** (`libs/list-types/pht-weekly-hearing-list/src/locales/en.ts:13`)
   - **Impact:** GOV.UK style guidance discourages "please". The ticket explicitly says to keep the existing AST/CIC wording, so this is out of scope here. Raise it with content design if the prefix is revisited across all list types.

## ✅ Positive Feedback

- **Same markup in all three templates, with the anchor on one line.** This avoids stray whitespace before the full stop. The page reads "...member of the public (opens in new tab)." The newline between the prefix and `<a>` collapses to a single space, which is correct.
- **`rel="noopener noreferrer"` is present on every `target="_blank"`.** This prevents reverse tabnabbing.
- **No XSS risk introduced.** All interpolated values are static locale strings and use autoescaped `{{ }}` output. Nothing uses `| safe`.
- **The accessible name now includes "(opens in new tab)" inside the link text** (WCAG 2.2 SC 2.4.4 / 3.2.5 and the GOV.UK link guidance). Screen readers announce it as part of the link.
- **The tests would catch a regression.** `toBe` on the trimmed link text fails if `{{ opensInNewTab }}` is removed, because Nunjucks renders an undefined value as an empty string. The `target`/`rel` checks use exact `toBe`. `parent().text()` containing `"... (opens in new tab)."` fails if whitespace creeps in before the full stop.
- **The new PHT test file follows `.claude/rules/testing.md`:**
  - It uses `createTestEnvironment` and checks DOM structure with Cheerio.
  - It uses `toHaveLength`, layered builders (`buildHearing`, `buildHeader`) and a `COLUMN` index constant.
  - It checks the empty-table case, Welsh rendering and locale-key parity (`:80-88`).
  - It has no AAA comments, and the interface sits at the bottom of the file, per the module-ordering convention.
- **The PHT PDF template is not affected.** `libs/list-types/pht-weekly-hearing-list/src/pdf/pdf-template.njk:20-22` does not reference `importantInformationLinkPrefix`, so adding the key changes nothing there. A PDF does not need "(opens in new tab)".
- **No other code renders the PHT locale keys.** The email-summary, rendering and conversion folders do not reference `importantInformation*`.
- **Biome passes** on all changed files ("Checked 11 files ... No fixes applied").

## Test Coverage Assessment

- **Unit tests:** Adequate and well targeted. Scoped run from `apps/web` for the three page folders: **6 test files passed, 82 tests passed, 0 failed**. This includes the new PHT template test and the existing controller tests.
- **E2E tests:** None added, which is justified. No spec in `e2e-tests/` asserts on this link for AST, CIC or PHT (per the plan), and the template tests cover the acceptance criteria. A change this small does not need a new journey.
- **Accessibility tests:** No automated axe run was added. The change itself improves accessibility (the link's accessible name now warns about the new tab), and the template tests assert the accessible text directly. Existing E2E axe coverage is unaffected.
- **Statement coverage per changed workspace:**
  - `@hmcts/pht-weekly-hearing-list` (`libs/list-types/pht-weekly-hearing-list`): **Statements 100% (29/29)**, Branches 100%, Functions 100%, Lines 100%. 59 tests passed. The only change in this workspace is the added locale keys.
  - `apps/web`: only `.njk` templates and `*.njk.test.ts` files changed. No TypeScript source changed, so TS statement coverage is unaffected. A full-repo coverage run was not done on purpose (it is slow, and `server.test.ts` fails locally because of a port 8080 conflict that has nothing to do with this change).

## Acceptance Criteria Verification

- [x] The observe-hearing link on the AST, CIC and PHT list pages opens in a new tab (`target="_blank" rel="noopener noreferrer"`)
  - AST `apps/web/src/pages/(list-types)/ast-daily-hearing-list/ast-daily-hearing-list.njk:43`
  - CIC `apps/web/src/pages/(list-types)/cic-weekly-hearing-list/cic-weekly-hearing-list.njk:40`
  - PHT `apps/web/src/pages/(list-types)/pht-weekly-hearing-list/pht-weekly-hearing-list.njk:26`
- [x] The link reads "... (opens in new tab)" in English and "... (yn agor mewn tab newydd)" in Welsh
  - `{{ opensInNewTab }}` is inside the anchor in all three templates (same lines as above)
  - Values come from `libs/web-core/src/locales/en.ts:5` / `cy.ts:5` via `libs/web-core/src/middleware/i18n/locale-middleware.ts:72`
- [x] The `.njk.test.ts` files for all three templates assert the `target`/`rel` attributes and the new-tab text in both locales
  - AST `ast-daily-hearing-list.njk.test.ts:176-186` (en), `:188-198` (cy)
  - CIC `cic-weekly-hearing-list.njk.test.ts:155-165` (en), `:167-177` (cy)
  - PHT `pht-weekly-hearing-list.njk.test.ts:127-137` (en), `:220-230` (cy)

## Next Steps

- [ ] Optional: apply suggestions 1-3 (use the real web-core locale strings in tests, remove the overlapping older tests, consider `it.each`)
- [ ] Run `yarn lint:fix` from the root before committing (Biome already passes on the changed files)
- [ ] Remember to `git add` the new untracked `pht-weekly-hearing-list.njk.test.ts`, and do not commit the unrelated untracked files (`AST.mock.up.docx`, `docs/demo/`, other `docs/tickets/*`)

## Overall Assessment

**APPROVED**

All three acceptance criteria are met and backed by tests that would fail if they regressed. There are no security, accessibility or convention issues. Coverage is 100% statements in the changed lib workspace, and no TS source changed in `apps/web`. The remaining items are optional tidy-ups.
