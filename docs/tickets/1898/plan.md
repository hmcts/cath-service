# Technical Plan: #1898 Fix SonarCloud reliability issues on master

## 1. Technical Approach

This is a code-quality ticket with no UI, schema or route changes. The aim is to clear every high and medium reliability issue, and to fix or Accept the low ones, **without changing behaviour**. Every change has to be either a proven equivalent rewrite (covered by unit tests), or a test-only fix. **One deliberate exception:** email validation is tightened in this ticket (decision 3), so `a@b..c`, `a@.b.c` and `a@b.c.` are rejected from now on.

The work is split into five PRs, following the order the ticket suggests. Each one is small enough to review on its own:

| PR | Scope | Rules | Severity |
|---|---|---|---|
| 1 | ReDoS regexes in application code, the audit-log unhandled promises, and the two broken test assertions | S8786, S9383, S9072, S5845 | High/Medium |
| 2 | Mechanical fixes: `replaceAll`, `Number.parseInt`, Unicode-aware string methods | S7781, S7773, S7758 | Low/Medium |
| 3a-3d | `S7503` async-without-await, one PR per package group | S7503 | Low |
| 4 | `apps/ui-baseline`: exclude it from analysis (decided) | S7688, S8786 (10), others | High/Medium |

PR 1 on its own removes all the medium and high issues in application code. Once PR 4 lands, the Reliability rating should move from D to A.

Two general principles:
- **Prefer non-regex string operations** where the regex only trims a suffix. They are linear by construction, and Sonar will not re-flag them.
- **Do not export private helpers just to test them** (CLAUDE.md). Test through the public function, or move the helper to a module where it is genuinely shared and intended to be public.

## 2. Implementation Details

**Template source:** n/a. There is no UI, and the ticket is in `full` format, so no wireframe, accessibility or specification sections apply.

### 2.1 PR 1: ReDoS regexes (S8786)

The line numbers given in the ticket are still accurate on `master`.

#### a) `libs/inactive-accounts/src/inactive-accounts/notifications.ts:77` (`serviceUrl`)

Current:
```ts
return url.replace(/\/+$/, "");
```
Problem: the regex is unanchored at the start, so an input like `"////…x"` is retried from every `/` position. That is quadratic.

Fix: strip trailing slashes with a loop. This is identical behaviour.
```ts
let end = url.length;
while (end > 0 && url[end - 1] === "/") end--;
return url.slice(0, end);
```
Tests go through `getNotificationSettings()` (the existing test file sets `CATH_SERVICE_URL`):
- `https://cath.test` gives links based on `https://cath.test` (unchanged)
- `https://cath.test/` gives `https://cath.test`
- `https://cath.test///` gives `https://cath.test` (several trailing slashes)
- `https://cath.test/base/` gives `https://cath.test/base` (only trailing slashes go, inner ones stay)

#### b) `libs/list-types/common/src/conversion/validators.ts:13` (`EMAIL_PATTERN`)

Current:
```ts
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
```
Problem: `[^\s@]` includes `.`, so in the domain part `[^\s@]+\.[^\s@]+` the engine can split on any dot. A long dotted string that fails gives polynomial backtracking. This one does run on uploaded Excel content, through `validateEmailFormat` in `interim-applications-daily-cause-list-config.ts`.

**Decision (tighten in this ticket).** Replace it with the linear regex:
```ts
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
```
The domain labels exclude `.`, so each label is delimited by a mandatory `.` and there is only one way to split the input. Matching is linear. This **deliberately changes behaviour**: `a@b..c` (empty label), `a@.b.c` (leading dot) and `a@b.c.` (trailing dot) were accepted and are now rejected. Those are not deliverable addresses, so a spreadsheet containing them was already wrong. Call the change out in the PR description.

`EMAIL_PATTERN` is re-exported from `libs/list-types/common/src/index.ts`, but nothing in the repo imports it. Remove the export, keep the pattern private to `validators.ts`, and leave `validateEmailFormat` as the public API.

The same regex appears in `libs/notification/src/report-email-config.ts:2`. Sonar did not list it, but it has the same backtracking profile. **Decision: fix it in PR 1** with the same pattern. Keep a private constant in each lib rather than adding a `@hmcts/notification` → `@hmcts/list-types-common` dependency for one regex. `libs/system-admin-pages/src/audit-log/service.ts` `validateEmail` already uses bounded quantifiers and a 254-character guard, so it is out of scope.

Tests, added to `validators.test.ts` through `validateEmailFormat`:
- Accept: `clerk@justice.gov.uk`, `a@b.c`, `user.name+tag@example.com`, `first.last@sub.example.co.uk`
- Reject (newly, by the tightening): `a@b..c`, `a@.b.c`, `a@b.c.`
- Reject (as before): `clerk@justice` (no dot), `a@.b` (dot only first), `a@b.` (dot only last), `a@.` , `@b.c`, `a@`, `a@@b.c`, `a@b@c.d`, `clerk @justice.gov.uk`, `clerk@justice.gov.uk ` (trailing space), `a@b.c\n`, `clerk.justice.gov.uk`
- Performance guard: `"a@" + ".".repeat(50_000) + "@"` returns (rejects) in under 100 ms

#### c) `libs/list-types/magistrates-public-list/src/rendering/renderer.ts:171` (`formatPublicationTime`)

Current:
```ts
return raw
  .replace(/:00\s*(am|pm)$/i, (_, suffix) => suffix.toLowerCase())
  .replace(/\s+(am|pm)$/i, (_, suffix) => suffix.toLowerCase());
```

#### d) `libs/list-types/magistrates-standard-list/src/rendering/renderer.ts:299` (`formatAmPmTime`)

Current:
```ts
return raw.replace(/\s+(am|pm)$/i, (_, s) => s.toLowerCase());
```

Problem in both (c) and (d): `\s+(am|pm)$` is unanchored, so runs of whitespace backtrack. `raw` always comes from `toLocaleTimeString("en-GB", …)`, so the real-world risk is low. It is still flagged.

Fix: add one shared, exported helper to `libs/list-types/common/src/rendering/date-formatting.ts`, which both packages already depend on, and use string operations:
```ts
export function compactMeridiem(raw: string, { dropZeroMinutes = false } = {}): string {
  const suffix = raw.slice(-2).toLowerCase();
  if (suffix !== "am" && suffix !== "pm") return raw;
  const body = raw.slice(0, -2);
  const trimmed = body.trimEnd(); // trimEnd strips exactly the JS \s set (WhiteSpace + LineTerminator)
  if (dropZeroMinutes && trimmed.endsWith(":00")) return trimmed.slice(0, -3) + suffix;
  if (trimmed === body) return raw; // \s+ needs at least one whitespace; preserve original case
  return trimmed + suffix;
}
```
- Public list: `compactMeridiem(raw, { dropZeroMinutes: true })`
- Standard list: `compactMeridiem(raw)`

Why this is equivalent:
- `String.prototype.trimEnd` and the regex `\s` use the same character set, including U+00A0 and U+202F. Some ICU versions emit U+202F before am/pm.
- The `trimmed === body` guard keeps the regex behaviour that `"9:30AM"` (no whitespace) is left untouched.
- For the public list, the first regex (`:00\s*`, zero or more spaces) runs before the second. The result `9am` has no whitespace, so the second regex is a no-op. The helper's ordering reproduces this.

Export the helper from `libs/list-types/common/src/index.ts`. It is shared by two packages, so testing it directly is legitimate. Tests, in `date-formatting.test.ts`:
- Default mode: `"9:30 am"` gives `"9:30am"`; `"9:30 PM"` gives `"9:30pm"`; `"9 am"` gives `"9am"`; `"9:30\u202Fam"` gives `"9:30am"`; `"9:30\u00A0am"` gives `"9:30am"`; `"9:30   am"` gives `"9:30am"`; `"9:30am"` stays the same; `"9:30AM"` stays `"9:30AM"` (no whitespace, case preserved); `"09:30"` stays the same; `""` stays `""`; `" am"` gives `"am"`
- `dropZeroMinutes`: `"9:00 am"` gives `"9am"`; `"12:00 pm"` gives `"12pm"`; `"9:00am"` gives `"9am"`; `"9:00AM"` gives `"9am"` (the regex lowercases here, because `\s*` allows zero spaces); `"10:00 am"` gives `"10am"`; `"9:30 am"` gives `"9:30am"`; `"9:300 am"` gives `"9:300am"`
- Performance guard: `" ".repeat(50_000) + "x"` returns quickly
- Existing renderer tests in both packages must pass unchanged. Add one renderer test per package for an on-the-hour sitting and a non-zero-minute sitting in BST and in GMT, if they are not already covered.

#### e) `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts:180` (`toLocalDateTimeString`; the ticket says 162)

Current:
```ts
return date.toISOString().replace(/\.?0*Z$/, "");
```
Problem: `0*Z$` is unanchored on the left, so a run of zeros backtracks. The input is fixed-length `toISOString()` output, so the risk is theoretical.

The behaviour to preserve is the leftmost-match result: `.000Z` becomes `""`, `.120Z` becomes `.12`, `.100Z` becomes `.1`, `.010Z` becomes `.01`, and `.123Z` stays `.123`. The dot is only removed when every fraction digit is zero.

Fix (independent of the length, so it also handles `+YYYYYY` years):
```ts
const iso = date.toISOString();          // always "...ss.sssZ"
const base = iso.slice(0, -5);
const millis = iso.slice(-4, -1);
let end = millis.length;
while (end > 0 && millis[end - 1] === "0") end--;
return end === 0 ? base : `${base}.${millis.slice(0, end)}`;
```
An invalid `Date` still throws `RangeError` from `toISOString()`, the same as today.

Tests: extend the existing `it.each` in `service.test.ts` (around line 226). It already covers `.000`, `.123` and `.120`. Add:
- `.100Z` gives `.1`
- `.010Z` gives `.01`
- `.001Z` gives `.001`
- non-zero seconds with `.500Z`, for example `09:30:10.500Z` gives `09:30:10.5`, which proves the zeros in the seconds are not touched
- a midnight value `2026-06-15T00:00:00.000Z` gives `2026-06-15T00:00:00`

### 2.2 PR 1: Unhandled promises (S9383), `libs/system-admin-pages/src/audit-log/middleware.ts`

The ticket is correct. `logCompletionEntry` sets `completionLogged`, returns early on opt-out, and wraps `generateActionName`, `generateDetails` and `logAction` in `try/catch` that logs to `console.error`. It cannot reject today. The four call sites are lines 82, 95, 108 and 113.

Fix: prefix each call with `void`, for example `void logCompletionEntry("success", body);`. This keeps the response non-blocking, so the timing is unchanged. `.catch` would duplicate the internal handler. If a reviewer prefers belt-and-braces, use `.catch((error) => console.error("Failed to create completion audit log entry:", error))` at the call sites. The choice is cosmetic.

Also in this file:
- The outer `return async (req, res, next) => { … }` has no `await`, so it is an S7503 site. Drop `async` here, because Express 5 is happy with a sync middleware. Check that `middleware.test.ts` does not `.then` the result (see risks in section 3).
- Lines 158, 171, 172, 277, 292, 312 and 319 are S7781 sites. Leave them for PR 2, to keep PR 1 focused.

Test: in `middleware.test.ts`, make `logAction` reject, trigger `res.json` / `res.send` / `res.render` (with errors) / `res.redirect` (explicit `shouldLog`), and assert:
- no unhandled rejection
- `console.error` called with `"Failed to create completion audit log entry:"`
- the original response method still called

If these tests already exist, keep them and note that.

### 2.3 PR 1: Broken test assertions

#### `apps/web/src/assets/js/select_all.test.ts:374` (S9072)
```ts
expect(async () => { await loadSelectAllScript(); }).not.toThrow();
```
The async callback returns a promise, and a sync `toThrow` never inspects it, so the test passes whatever happens. The expectation is "no error", so the right matcher is `.resolves`, not `.rejects` as the ticket suggests:
```ts
await expect(loadSelectAllScript()).resolves.toBeUndefined();
```
The `it` callback is already `async`.

#### `apps/api/src/server.test.ts:73` (S5845)
```ts
listen: vi.fn((port: number, callback: () => void) => { expect(port).toBe("4000"); ... })
```
`server.ts` passes `process.env.API_PORT || 3001` to `listen`, so at runtime the port really is the string `"4000"` and the comparison passes. The problems are:
1. The mock types `port` as `number`, so Sonar sees number vs string.
2. The `expect` runs inside the mocked `listen`. If it failed, the throw would be caught by `startServer`'s `try/catch` and turned into `process.exit(1)`, which is mocked. The test would never fail.

Fix: give the listen mock its own variable, type `port` as `number | string`, remove the inner `expect`, and assert after the import:
```ts
expect(listen).toHaveBeenCalledWith("4000", expect.any(Function));
expect(mockExit).not.toHaveBeenCalled();
```
Do not change `server.ts`. Coercing the port to a number would be a behaviour change, and it is out of scope.

### 2.4 PR 2: Mechanical fixes

**S7773, `libs/list-types/common/src/rendering/crown-utilities.ts:82-83`.** Change `parseInt(parts[0], 10)` and `parseInt(parts[1], 10)` to `Number.parseInt`. These are the only bare `parseInt` calls in tracked app/lib code. The behaviour is identical.

**S7781, `replace(/…/g, …)` to `replaceAll(…)`.** Sonar reports 29. A grep of tracked, non-test, non-excluded source finds about 36 candidates, because some are in Sonar-excluded or chained multi-line calls. Treat the Sonar issue list as the authoritative list. The rewrite rules:
- When the pattern is a literal character or string, use a string argument: `replace(/'/g, "''")` becomes `replaceAll("'", "''")`. **Careful:** with a string pattern, `$` in the replacement is still special (`$&`, `$1`). Check each replacement string. `"''"`, `"_"`, `"+"`, `"/"`, `"."` and `" "` are safe.
- When the pattern is a character class, quantifier or capture group, keep the regex with the `g` flag: `replace(/\s+/g, " ")` becomes `replaceAll(/\s+/g, " ")`. `replaceAll` throws a `TypeError` on a regex without `g`, so the flag must stay.

Sites by package:
- `apps/postgres` (`generate-seed-sql.ts:112`)
- `apps/web` (`assets/js/table-search.ts:59`, `(system-admin)/edit-list-type-search-config/index.ts:46`). Check that `table-search.ts` is bundled for browsers that support `replaceAll`. All evergreen browsers have since 2020, and Vite targets modern browsers.
- `libs/auth` (`cft-idam/token-client.ts:51`, `crime-idam/token-client.ts:51`)
- `libs/legacy-third-party-fulfilment` (`push/multipart.ts:26`)
- `libs/list-types/common` (`non-strategic-excel-validation.ts:125,130`, `validation/json-validator.ts:25`)
- `libs/location` (`location-type.ts:10`), `libs/location-migration` (`plan/location-matcher.ts:16`)
- `libs/migration` (`run/run-audit.ts:35,45,46`, `run/run-views.ts:47`)
- `libs/pip-api-client` (`response-preview.ts:20`)
- `libs/publication` (`processing/service.ts:683,713`)
- `libs/system-admin-pages` (`audit-log/blob-explorer-download.ts:6`, `audit-log/blob-explorer-resend.ts:49`, `audit-log/middleware.ts:158,171,172,277,292,312,319`, `court-maintenance/form-input.ts:7`, `services/formatting.ts:28`)
- `libs/test-data-cleanup` (`matching/where-builders.ts:135`), `libs/test-support` (`test-data-cleanup.ts:72`)
- `libs/third-party-user` (`key-vault-service.ts:16,17`)
- `libs/web-core` (`filters/kebab-case.ts:4,5`, `filters/time.ts:18`)

**S7758, Unicode-aware methods.** Sonar reports 4. The grep finds 3:
- `libs/auth/src/cft-idam/token-client.ts:55` and `libs/auth/src/crime-idam/token-client.ts:55`: `c.charCodeAt(0)` on `atob(...).split("")`. `atob` output is a binary string with every code unit at most 0xFF, so `c.codePointAt(0)` is identical. Use `codePointAt(0)!` or `?? 0` to satisfy strict types.
- `libs/system-admin-pages/src/reference-data-upload/parsers/csv-parser.ts:28`: `csvText.charCodeAt(0) === 0xfeff` becomes `csvText.codePointAt(0) === 0xfeff`. U+FEFF is in the BMP, so this is identical. Alternatively, `csvText.startsWith("\uFEFF")`.
- 4th site (confirmed from the SonarCloud API): `apps/ui-baseline/core/compare/file-compare.ts:319`, `letter.charCodeAt(0) - 64` in `byCell`. `letters` only ever holds `A-Z`, so `letter.codePointAt(0)!` is identical. **Decision: fix it** even though PR 4 excludes `apps/ui-baseline`. It is a one-line change and stays correct if the exclusion is ever removed.

Tests for PR 2: the existing tests cover these call sites, so run `yarn test` for the affected packages. Add a unit test only where none exists for a changed line. In particular:
- `parseJwt` with a payload containing non-ASCII (UTF-8) characters, for example a name with `é`, in both token clients
- `csv-parser` with and without a BOM

### 2.5 PR 3: S7503 async functions without `await` (about 193)

Rule of thumb: **remove `async` only when nothing relies on the return value being a Promise.** Otherwise satisfy the rule another way, or mark the issue Accepted.

**Decision (Accept policy):** fix wherever possible: remove `async`, or use `return await` for Prisma. Mark an issue Accepted in SonarCloud only when it can't be fixed without changing behaviour (rules 3 and 4 below). Give the specific reason in the Sonar comment, and list every Accepted issue (file, line, reason) in the PR description so reviewers can check them.

For each flagged function:
1. **Express page controllers and middleware.** Express 5 accepts sync handlers, and sync throws still reach the error handler. Removing `async` is safe at runtime. Check the tests before changing (see section 3).
2. **Functions that `return prisma.x.…(…)` without awaiting**, for example most of `libs/subscriptions/src/repository/queries.ts`. **Do not just remove `async`.** Prisma returns a lazy `PrismaPromise` that only executes when `.then` is called. Today the `async` wrapper makes it eager. Use `return await prisma…`. That fixes the rule, keeps execution eager, and callers and tests that use `.rejects` keep working.
3. **Functions that validate and then `throw` before returning a promise**, for example `createSubscription` and `removeSubscription` in `libs/subscriptions/src/repository/service.ts` if they are flagged. Removing `async` turns a rejection into a synchronous throw. That breaks `await expect(fn()).rejects…` tests (`service.test.ts:67,80,88,120,137,298,307`) and any caller that does `.catch`. Keep `async` and Accept.
4. **Functions implementing an interface or type that declares `Promise<T>`.** Keep `async` and Accept with the reason "signature required by interface/route contract".

Split into PRs:
- **3a** `apps/web` (about 96): admin, system-admin and verified page controllers
- **3b** `libs/system-admin-pages` (about 31)
- **3c** `libs/subscriptions` (about 16). Most of these fall under rule 2 or 3, so expect mostly `return await` and Accepted rather than removals.
- **3d** everything else

Within each PR, take one file at a time: remove `async`, drop any `Promise<…>` return annotation, run that file's tests, and fix or revert as needed.

### 2.6 PR 4: `apps/ui-baseline`

Findings:
- Every script the rule names starts with `#!/usr/bin/env bash`: `pip/baseline.sh`, `make-cert.sh`, `setup.sh`, `start-frontend.sh`, `stop.sh` and `report/baseline-report.sh`. Converting `[` to `[[` (S7688) is therefore valid if the team decides to fix rather than exclude.
- Current `sonar-project.properties`: `sonar.sources=apps,libs`, `sonar.tests=apps,libs`. `sonar.exclusions` covers `node_modules`, `dist`, `build`, `*.d.ts`, migrations, `locales`, `*config.ts`, `*.build.ts`, `en.ts`/`cy.ts`, `mock-*.ts`, `.github` and `*.mjs`. Nothing excludes `apps/ui-baseline`.
- Caveat for the "not shipped" argument: `apps/ui-baseline` **is** built as an image (`job.build-and-publish-images.yml`) and deployed as a hosted parity-check release (`job.helm-deploy.yml`). It is internal test tooling, used by testers, not citizens, but it does run in our environments.

**Decision: exclude it.** Append `,apps/ui-baseline/**` to `sonar.exclusions`, and add `apps/ui-baseline/**` to `sonar.test.exclusions` so its tests are not analysed either. This removes the 71 reliability issues, and the 356 maintainability issues. The maintainability ticket must apply the same exclusion; reference this ticket from it. In the PR, note that the excluded code still runs as a hosted parity check.

### Files to change (summary)

PR 1:
- `libs/inactive-accounts/src/inactive-accounts/notifications.ts`, `notifications.test.ts`
- `libs/list-types/common/src/conversion/validators.ts`, `validators.test.ts`, `src/index.ts`
- `libs/notification/src/report-email-config.ts` and its test
- `libs/list-types/common/src/rendering/date-formatting.ts`, `date-formatting.test.ts`, `src/index.ts`
- `libs/list-types/magistrates-public-list/src/rendering/renderer.ts`, `renderer.test.ts`
- `libs/list-types/magistrates-standard-list/src/rendering/renderer.ts`, `renderer.test.ts`
- `libs/third-party-subscription-fulfilment/src/fulfilment/service.ts`, `service.test.ts`
- `libs/system-admin-pages/src/audit-log/middleware.ts`, `middleware.test.ts`
- `apps/web/src/assets/js/select_all.test.ts`
- `apps/api/src/server.test.ts`

PR 2: `crown-utilities.ts`, the S7781/S7758 sites listed in 2.4, and `apps/ui-baseline/core/compare/file-compare.ts`.

PR 3: the flagged controllers, middleware and services, per package.

PR 4: `sonar-project.properties`.

## 3. Error Handling & Edge Cases (behaviour-preservation risks)

- **The email regex deliberately tightens validation.** `a@b..c`, `a@.b.c` and `a@b.c.` are accepted today and will be rejected. A spreadsheet that uploads now could start failing validation in the interim applications daily cause list. A `PI_TEAM_EMAIL` value in that shape would also stop report emails. Neither shape is a deliverable address, so the risk is low, but state it in the PR and check the `PI_TEAM_EMAIL` values in each environment before merging.
- **Meridiem helper:** keep case preservation when there is no whitespace, keep the "zero or more spaces" handling for the `:00` branch, and keep the full `\s` set, including U+202F and U+00A0. These are all pinned by direct tests. The ICU version on build agents can change the separator character, which is why the U+202F cases matter.
- **`toLocalDateTimeString`:** only trailing zeros of the fraction are removed, and the dot only goes when all three digits are zero. This output goes to third-party consumers as legacy Jackson `LocalDateTime`, so any change would be visible externally. It is pinned by tests.
- **`replaceAll` with string patterns:** `$` sequences in the replacement are still interpreted. Keep the regex form wherever the replacement uses `$1` or `$&`. `replaceAll` with a non-global regex throws a `TypeError`, so the `g` flag must stay on every regex argument.
- **`void` on audit logging:** fire-and-forget timing is unchanged. If `logCompletionEntry` is later changed and starts throwing outside its `try`, the rejection is still unhandled at runtime, just no longer flagged. Keep the internal `try/catch` covering everything after the opt-out check.
- **S7503 removals:**
  - **Test helpers that wait on returned promises.** For example, `callHandler` in `apps/web/src/pages/(admin)/manual-upload*/index.test.ts`, `non-strategic-upload*/index.test.ts` and several `(system-admin)/*-list-type*/index.test.ts` files does `new Promise((resolve) => { const r = handler(req, res, next); if (r instanceof Promise) r.then(resolve) })`. If a final handler becomes sync and does not call `next`, that promise never resolves and the **test hangs until timeout**. Either update the helper to resolve when the result is not a Promise, or keep those handlers `async`.
  - **Tests using `.rejects`** on a controller, for example `(verified)/pending-subscriptions/index.test.ts:162`, break if the handler starts throwing synchronously. Change them to `expect(() => …).toThrow`, or keep `async`.
  - **Tests that `await GET(...)` or `await POST(...)`** (about 94 files in `apps/web/src/pages`) keep working, because `await` on a non-promise is fine.
  - **Prisma lazy promises (rule 2 in 2.5).** Removing `async` from a `return prisma…` function makes the query lazy. A caller that does not `await` (fire-and-forget) would silently stop executing it.
  - **TypeScript:** dropping `async` while keeping a `Promise<void>` annotation is a compile error. Drop or adjust the annotation. `RequestHandler` accepts either a sync or an async return.
- **Sonar exclusion:** excluding `apps/ui-baseline` also removes its coverage from the dashboard. That is acceptable for tooling, but say so in the PR.

## 4. Acceptance Criteria Mapping

| Acceptance criterion | How it is met |
|---|---|
| No high or medium reliability issues on `master`; rating D to A | PR 1 clears S8786 (app code, 5), S9383 (4), S9072 (1) and S5845 (1). PR 2 clears S7773 (2, medium). PR 4 clears the 25 S7688 (high) and 10 S8786 in `apps/ui-baseline`. Check the SonarCloud rating after the PR 4 merge. |
| Low issues fixed or Accepted with a reason | PR 2 (S7781, S7758) and PR 3 (S7503). Accepted items are recorded in SonarCloud with reasons such as "Returns PrismaPromise; async keeps execution eager", "Validation throw must surface as rejection", or "Signature required by interface". |
| `apps/ui-baseline` decision made and applied | PR 4 adds `apps/ui-baseline/**` to `sonar.exclusions` and `sonar.test.exclusions` (decision 1). The maintainability ticket applies the same exclusion. |
| `yarn test` and `yarn lint` pass, behaviour unchanged, regex changes have unit tests | Every PR runs `yarn test` and `yarn lint`. Regex changes come with the input tables in section 5. Existing renderer, notification and fulfilment tests pass unchanged. The only intended behaviour change is the tightened email check (decision 3), which is called out in the PR 1 description. |

## 5. Test Scenarios

Unit tests (Vitest, AAA, co-located):

1. **`serviceUrl` via `getNotificationSettings`:** no trailing slash, one, several, and an inner path with a trailing slash.
2. **`validateEmailFormat`:**
   - accepts: `clerk@justice.gov.uk`, `a@b.c`, `user.name+tag@example.com`, `first.last@sub.example.co.uk`
   - rejects: `a@b..c`, `a@.b.c`, `a@b.c.` (newly rejected), `clerk@justice`, `a@.b`, `a@b.`, `a@.`, `@b.c`, `a@`, `a@@b.c`, `a@b@c.d`, `clerk @justice.gov.uk`, `clerk@justice.gov.uk `, `a@b.c\n`, `clerk.justice.gov.uk`
   - a 50k-character pathological input completes quickly
3. **`report-email-config` email check:** the same accept/reject table, tested through the module's public function.
4. **`compactMeridiem`:** the default and `dropZeroMinutes` tables in 2.1(c/d), including U+202F, U+00A0, several spaces, no whitespace with uppercase, non-am/pm strings, the empty string, and the pathological whitespace input.
5. **Magistrates public and standard renderers:** on-the-hour and non-zero-minute sittings in GMT and BST render as before, for example `9am`, `9:30am`, `12pm`.
6. **`toLocalDateTimeString` via `sendPublicationToThirdParties` metadata:** `.000`, `.123`, `.120` (existing), plus `.100`, `.010`, `.001`, `.500` with non-zero seconds, and midnight.
7. **Audit-log middleware:** when `logAction` rejects for each of json, send, render-with-errors and redirect, there is no unhandled rejection, the error is logged, and the response is still sent.
8. **`select_all.test.ts`:** "no select-all checkboxes" uses `await expect(...).resolves`.
9. **`server.test.ts`:** a custom port asserts `listen` was called with `"4000"` and `process.exit` was not called.
10. **PR 2 regressions:**
    - `parseJwt` with a UTF-8 payload, for both token clients
    - `csv-parser` with and without a BOM
    - `formatPddaSittingTime` (existing tests)
    - existing tests for each `replaceAll` site
11. **PR 3:** the existing controller and service tests pass per package, with test helpers updated where a handler becomes sync.

**No E2E tests.** No page, route, content or user journey changes. Every change is an internal rewrite (equivalent, apart from the tightened email check) or a test fix, and unit tests cover the exact inputs and outputs more precisely and cheaply than Playwright. The existing E2E suite runs in CI as a regression net.

## 6. Decisions (resolved 2026-12-30)

1. **`apps/ui-baseline`:** exclude it from analysis via `sonar.exclusions` and `sonar.test.exclusions`. The maintainability ticket applies the same exclusion.
2. **`libs/notification/src/report-email-config.ts`:** fix it in PR 1 with the same regex.
3. **Email validation:** tighten it in this ticket. `a@b..c`, `a@.b.c` and `a@b.c.` are now rejected.
4. **S7503:** fix every issue that can be fixed (remove `async`, or use `return await` for Prisma). Mark the rest Accepted in SonarCloud with a specific reason, and list them in the PR.
5. **4th S7758 site:** `apps/ui-baseline/core/compare/file-compare.ts:319`. Fix it in PR 2.

## CLARIFICATIONS NEEDED

- Someone with SonarCloud permission to mark issues Accepted is needed for the leftover S7503 issues. Confirm who before PR 3 merges.
- Check the `PI_TEAM_EMAIL` value in each environment against the tightened regex before PR 1 merges.
