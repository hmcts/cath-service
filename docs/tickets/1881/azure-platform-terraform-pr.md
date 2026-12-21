# cath: rename /courts-tribunals-list to /alphabetical-search in WAF rate-limit rules

## What

In the `cath` frontend in the `prod`, `stg`, `demo` and `test` tfvars, `/courts-tribunals-list` becomes `/alphabetical-search` in
both `RateLimitGeneralPages` and `RateLimitAllOtherPages`. That is 8 one-line changes.

CaTH renamed this page back to pip-frontend's path in hmcts/cath-service#1808. The old path now returns 404.

Nothing else changes: operators, thresholds, priorities, actions and the prod IP allow-list are the same.

## Expected `terraform plan`

In each environment, the cath WAF policy changes in place, and only the `match_values` of its two rate-limit
custom rules change. Treat anything else in the plan as unrelated drift.

## Note

These rules use `Contains`, and `"/"` is one of the values, so today they match every URL and the path list has
no effect. This PR only keeps the list accurate; fixing the matching is tracked in hmcts/cath-service#2152.

Refs: hmcts/cath-service#1881, hmcts/cath-service#1808

🤖 Generated with [Claude Code](https://claude.com/claude-code)
