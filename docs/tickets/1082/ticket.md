# #1082: ITHC: deploy ITHC as a separate workflow after a successful master promote (blocked — see #1067)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-09-28T11:53:36Z
**Updated:** 2026-12-29T11:30:09Z

## Description

## User Story

As a developer, I want ITHC deployed by its own GitHub Actions workflow after a successful master build and promote, so that ITHC deployments happen without manual intervention and an ITHC failure cannot turn the master build red.

Split out of #1020, which covers demo and perftest only.

## Background

Demo and perftest are deployed as **separate workflows** triggered when Main completes (#1093), not as jobs inside the master run:

```
push to master ─► Main: build → deploy aat → smoke test → promote   (green/red = aat only)
                    │ completes (workflow_run)
                    ├─► Demo:     check promoted → resolve image → deploy → smoke test
                    ├─► Perftest: check promoted → resolve image → deploy → smoke test
                    └─► ITHC:     same, added by this ticket
```

`job.check-promoted.yml` deploys only when every `Promote / …` job in the triggering Main run succeeded, and deploys that run's `head_sha` rather than master HEAD. ITHC should reuse it unchanged.

`workflow.ithc.yml` already exists (#1019) with `workflow_dispatch` and push to `ithc`. #1093 updated it to pass `sha: ${{ github.sha }}` to `job.resolve-promoted-images.yml`. It is not triggered by Main yet.

If branch sync (#1084, currently on hold) lands before this ticket is picked up, add `ithc` to the `sync-branches` job instead, and skip the `workflow_run` wiring below.

## Blocked

**Do not start before 2026-12-21.** ITHC's infrastructure can't be provisioned until then: the Key Vault name `cath-ithc` is held by a soft-deleted, purge-protected vault. See **#1067** for the detail and the unblock checklist.

Adding the `workflow_run` trigger before the environment exists would start an ITHC deploy after every promote and fail it. This ticket becomes actionable once #1067 is closed and the ITHC Flux overlay (#1069) is in place.

## Scope

Mirror `workflow.demo.yml` in `workflow.ithc.yml`:

- Add the trigger:
  ```yaml
  workflow_run:
    workflows: [Main]
    types: [completed]
    branches: [master]
  ```
- Add a `check-promoted` job (`permissions: actions: read`, `uses: ./.github/workflows/job.check-promoted.yml`)
- `resolve-images`: `needs: [check-promoted]`, `if: needs.check-promoted.outputs.should-deploy == 'true'`, `sha: ${{ needs.check-promoted.outputs.sha }}`
- `deploy-stage`: `needs: [check-promoted, resolve-images]`, `ref: ${{ needs.check-promoted.outputs.sha }}`
- Update the header comment (it still says ITHC is not called from `workflow.main.yml`)
- Check the smoke-test `runner-group`. Demo and perftest had to move to `azure-nonprod` because their private DNS zones are only linked to the stg runner vnet (#1086). Confirm which runner group can resolve the ITHC hosts
- Re-add `ithc` to `environments` in `workflow.main.yml` `infrastructure-stage` (and `workflow.preview.yml`) as part of #1067, if not already done

No changes to `workflow.main.yml` jobs are needed. ITHC must **not** be added as a job inside the master run.

## Acceptance Criteria

- [ ] #1067 closed and ITHC infrastructure applied in DCD-CNP-QA
- [ ] #1069 closed: the ITHC Flux overlay exists, so the `cath` namespace is present in the target cluster
- [ ] One manual `workflow_dispatch` of `workflow.ithc.yml` succeeds
- [ ] `workflow.ithc.yml` is triggered by Main completing on master (`workflow_run`) and gated by `job.check-promoted.yml`, the same as demo and perftest
- [ ] A merge to master that promotes starts a separate ITHC run that deploys the promoted commit, and smoke tests pass
- [ ] A Main run that doesn't promote (e.g. infrastructure-only change) produces an ITHC run with the deploy skipped
- [ ] An ITHC failure shows on the ITHC run only and doesn't affect the Main, Demo or Perftest runs

## Dependencies

- **#1067**: ITHC infrastructure, blocked until 2026-12-21
- **#1069**: ITHC Flux overlay
- **#1093**: separate demo/perftest workflows and `job.check-promoted.yml`
- **#1084**: only if branch sync has been adopted by then

## Out of Scope

- Demo and perftest: #1020, #1093, #1084
- DNS: #1021


## Comments

No comments on this issue.
