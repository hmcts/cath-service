# Tasks: #1881

Scope cut back (2026-12-21) to what the ticket asked for: the renamed path only. The rate-limit matching fix is split out;
see `follow-up-rate-limit-fix.md`.

## Implementation Tasks

### hmcts/azure-platform-terraform
- [x] Replace `"/courts-tribunals-list"` with `"/alphabetical-search"` in both cath rate-limit rules in prod, stg, demo and test (8 lines)
- [x] Confirm no `courts-tribunals-list` remains; `terraform fmt -check` passes
- [x] Push branch `cath-1881-rate-limit-paths` (`9724cf8`)
- [ ] Open the PR with `azure-platform-terraform-pr.md` as the description (`gh` is not logged in here)
- [ ] Check `terraform plan` per env changes only the cath rules' `match_values` (runs in that repo's CI)
- [ ] Apply via the Platform Ops process

### cath-service
- [x] `e2e-tests/tests/system-admin/court-maintenance.spec.ts`: `/courts-tribunals-list` → `/alphabetical-search`, `/audit-log-list` → `/audit-log-viewer`, `/audit-log-detail` → `/audit-log-details`
- [x] `apps/web/src/assets/js/filter-panel.ts`, `filter-overrides.scss`, `filter-panel.scss`: comments updated to `alphabetical-search`
- [x] `libs/web-core/src/views/components/phase-banner-content.njk.test.ts`: fixture `pageUrl` renamed (test passes, 7/7)
- [x] `e2e-tests/tests/session-timeout.spec.ts`: comment points at `alphabetical-search.spec.ts`
- [ ] Court-maintenance e2e journey passes (nightly only; no database here to run it locally)

### Follow-up
- [ ] Raise `follow-up-rate-limit-fix.md` as its own ticket
