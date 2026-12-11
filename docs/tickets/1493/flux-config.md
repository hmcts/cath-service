# #1493 cnp-flux-config changes

> Schedule: 03:00 UTC daily, alternating clusters (clarification 8, decided 2026-12-08, moved from 02:00 so it doesn't start alongside `cath-crons-purge-user-archive`). Configured for aat, demo,
> perftest and prod; prod is switched on when the Flux PR merges, so that merge waits for cut-over planning.

PR: hmcts/cnp-flux-config#49689. Merge order: hmcts/cath-service#1784 (#1483), then this ticket's PR, then a promoted
`cath-crons` image that contains `dist/migrate-users-scheduled.js`, then the Flux PR.

This follows `docs/tickets/918/flux-config.md` (a separate HelmRelease per script, with `00`/`01` schedules).

## Before the first run in an environment

A manual **All users** migration must have completed on Migration > Users in that environment. Until then the job
finds no watermark, writes no run, makes no PIP call, logs `Scheduled user migration refused: …` and exits 1.

## Why per-cluster schedules

The cath-crons chart sets `disableActiveClusterCheck: true`, so the CronJob runs in both the `00` and `01` clusters.
Each cluster runs on alternate days so the job runs once a day. Whatever happens in Kubernetes, the global
`active_lock` (#1483) lets only one migration run at a time; a run that finds it held exits 0 and the next day's window
covers the gap.

| Cluster | Schedule | Runs |
|---|---|---|
| `00` | `0 3 1-31/2 * *` | 03:00 UTC on odd days of the month |
| `01` | `0 3 2-30/2 * *` | 03:00 UTC on even days of the month |

## Files

`apps/cath/cath-crons-migrate-users-scheduled/`:

- `cath-crons-migrate-users-scheduled.yaml`: the base HelmRelease (below).
- `image-repo.yaml` and `image-policy.yaml`: registered in `apps/cath/automation/kustomization.yaml`, as for #918.
- `<env>/00.yaml` and `<env>/01.yaml` for `aat`, `demo`, `perftest` and `prod`: each sets `schedule` only.

Kustomizations:

- `apps/cath/<env>/base/kustomization.yaml` for each of the four environments: add the base HelmRelease as a resource.
- `apps/cath/<env>/00/kustomization.yaml` and `/01/kustomization.yaml`: add a patch for
  `../../cath-crons-migrate-users-scheduled/<env>/<cluster>.yaml`.

### Base HelmRelease

The PIP secrets and env are on **this release only** (decision 7), never in the shared `apps/crons/helm/values.yaml`
(`values.yaml.test.ts` enforces that). Helm replaces lists rather than merging them, so `keyVaults.cath.secrets`
restates **every** secret in the chart plus the four PIP ones. Any secret later added to the chart must be added here too.

The image marker points at this release's own image policy (`image-policy.yaml` above), as #918's
`cath-crons-purge-user-archive` does, not at the shared `cath-crons` policy.

**Keep every `alias`.** The crons start-up (`apps/crons/src/index.ts`) only knows the aliases in the shared chart, so it
can't map `pip-frontend-id` to `PIP_API_CLIENT_ID` itself. It works because the chart sets each alias as the CSI
`objectAlias`, so the secret is mounted as `/mnt/secrets/cath/PIP_API_CLIENT_ID` and the file name becomes the env var
name. A PIP secret listed without its alias would be mounted under its Key Vault name, the env var would be missing, and
every run would fail as source unavailable.

```yaml
apiVersion: helm.toolkit.fluxcd.io/v2
kind: HelmRelease
metadata:
  name: cath-crons-migrate-users-scheduled
spec:
  releaseName: cath-crons-migrate-users-scheduled
  values:
    job:
      releaseNameOverride: cath-crons-migrate-users-scheduled
      image: hmctsprod.azurecr.io/cath/cath-crons:prod-2a5199b-20261208153244 # {"$imagepolicy": "flux-system:cath-crons-migrate-users-scheduled"}
      # The chart default of 3600 is too short for a catch-up window after missed runs
      activeDeadlineSeconds: 21600
      environment:
        SCRIPT_NAME: migrate-users-scheduled
        MIGRATION_USER_SOURCE: 'http'
        PIP_ACCOUNT_MANAGEMENT_URL: 'https://pip-account-management.{{ if ne .Values.global.environment `prod` }}{{ get (dict `aat` `staging` `perftest` `test`) .Values.global.environment | default .Values.global.environment }}.{{ end }}platform.hmcts.net'
      keyVaults:
        cath:
          # Helm replaces lists, so this restates every secret in the cath-crons chart plus the PIP ones.
          # The aliases are required: they become the mounted file names, and so the env var names.
          secrets:
            - name: app-insights-connection-string
              alias: APPLICATION_INSIGHTS_CONNECTION_STRING
            - name: postgres-url
              alias: DATABASE_URL
            - name: govuk-notify-api-key
              alias: GOVUK_NOTIFY_API_KEY
            - name: pip-team-email
              alias: MEDIA_APPLICATION_REPORT_RECIPIENT_EMAIL
            - name: managed-redis-url
              alias: REDIS_URL
            - name: b2c-tenant-id
              alias: AZURE_B2C_TENANT_ID
            - name: b2c-<ENV>-graph-client-id
              alias: B2C_GRAPH_CLIENT_ID
            - name: b2c-<ENV>-graph-client-secret
              alias: B2C_GRAPH_CLIENT_SECRET
            - name: storageaccount-connection-string
              alias: AZURE_STORAGE_CONNECTION_STRING
            - name: storageaccount-name
              alias: AZURE_STORAGE_ACCOUNT_NAME
            - name: auto-pip-<ENV>-courtel-api
              alias: COURTEL_API_URL
            - name: courtel-certificate
              alias: COURTEL_CERTIFICATE
            - name: app-tenant-id
              alias: AZURE_TENANT_ID
            - name: pip-frontend-id
              alias: PIP_API_CLIENT_ID
            - name: pip-frontend-pwd
              alias: PIP_API_CLIENT_SECRET
            - name: pip-account-management-scope
              alias: PIP_ACCOUNT_MANAGEMENT_SCOPE
  chart:
    spec:
      chart: cath-crons
      version: ">=0.1.0-0"
      sourceRef:
        kind: HelmRepository
        name: hmctsprod-oci
        namespace: flux-system
      interval: 1m
```

### Per-cluster patch (`aat/00.yaml`; `01.yaml` uses `2-30/2`)

```yaml
apiVersion: helm.toolkit.fluxcd.io/v2
kind: HelmRelease
metadata:
  name: cath-crons-migrate-users-scheduled
spec:
  values:
    job:
      schedule: "0 3 1-31/2 * *"
```

## Time limit and catching up

The shared crons chart kills a Job after `activeDeadlineSeconds: 3600`. On the deadline Kubernetes sends SIGTERM, and
what happens next depends on where the run is:

- **Writing users:** the job finishes the current user, marks the run interrupted and releases the lock, inside the
  30-second grace period.
- **Waiting on the OG CaTH fetch:** the fetch can't be cancelled, and can take up to 6 minutes (3 attempts of 2 minutes,
  `libs/pip-api-client`). Kubernetes kills the pod after the 30-second grace period, so nothing is written and the run
  stays `IN_PROGRESS` holding the lock. Its heartbeat has stopped, so after 2 minutes it counts as stale. The next
  Migration > Users page load, manual start or scheduled run then marks it `FAILED` / `INTERRUPTED` and frees the lock.
  No data is lost.

Either way an interrupted run is `FAILED` and does **not** move the watermark, so the next day's window is larger still. A window that can't finish within the limit would therefore be killed every
day and never catch up.

- This release sets `activeDeadlineSeconds: 21600` (6 hours). That's well inside the 24 hours before the other cluster's
  run, and long enough for a catch-up after the job has been off for weeks. The value is a starting point: revisit it
  once aat shows real run times.
- **If it still keeps failing as interrupted** (run history shows `FAILED` / `INTERRUPTED` day after day): run a manual
  **All users** migration on Migration > Users. Web pods have no Job deadline, and a completed All users migration is a
  valid watermark, so the next scheduled run starts from it with a one-day window.

## Switching it off (no code change)

- **Pause:** suspend the **CronJob**, not the HelmRelease. `spec.suspend: true` on a Flux HelmRelease only stops Flux
  reconciling it; the CronJob already deployed keeps creating Jobs. Set `job.suspend: true` in the HelmRelease values
  instead. The `hmcts/job` chart renders it as the CronJob's `spec.suspend` (`job/templates/CronJob.yaml` in
  hmcts/chart-job). Runs already started are not affected.
- **Stop permanently** (after cut-over, or for the reverse migration #1492): remove the HelmRelease from the environment's
  `base/kustomization.yaml` and the `00`/`01` patches. Flux prunes the CronJob.

## Checking it on aat (S12)

1. Before any manual All users migration: `kubectl -n cath create job --from=cronjob/cath-crons-migrate-users-scheduled manual-1`
   and confirm it fails with the "manual All users migration must complete first" error and writes no run.
2. Run a manual All users migration on Migration > Users.
3. Trigger the job again and confirm the run did not fail as `SOURCE_UNAVAILABLE` (which would mean the PIP secrets
   did not reach the job: check the aliases above), and confirm a run with Started by "Scheduled" and counts in the run history, and a
   "Scheduled job" entry in the audit log.
4. Trigger it again and confirm nothing is migrated twice.
5. Suspend the CronJob (see above) and confirm no further Jobs are created.
