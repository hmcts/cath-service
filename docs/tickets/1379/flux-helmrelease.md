# #1379 cnp-flux-config changes (draft, not applied)

This is a draft for a separate PR to `hmcts/cnp-flux-config`. It copies the `cath-crons-purge-user-archive` layout from #918 (`docs/tickets/918/flux-config.md`, hmcts/cnp-flux-config#49220), so check it against that release as it is on `master` today before you raise the PR.

**Merge order:** merge this only after a `cath-crons` image that contains `dist/expired-user-communications.js` has been promoted. Before that, the job fails with "Cannot find module".

**Before you enable it on an environment**, check how many rows the first run will delete (plan Clarification 4):

```sql
SELECT count(*) FROM user_communication WHERE updated_at < now() - interval '30 days';
```

## Files

`apps/cath/cath-crons-expired-user-communications/cath-crons-expired-user-communications.yaml`:

```yaml
apiVersion: helm.toolkit.fluxcd.io/v2
kind: HelmRelease
metadata:
  name: cath-crons-expired-user-communications
spec:
  releaseName: cath-crons-expired-user-communications
  interval: 5m
  install:
    remediation:
      retries: 3
  upgrade:
    remediation:
      strategy: uninstall
      retries: 3
  values:
    job:
      releaseNameOverride: cath-crons-expired-user-communications
      image: hmctsprod.azurecr.io/cath/cath-crons:<current tag> # {"$imagepolicy": "flux-system:cath-crons-expired-user-communications"}
      environment:
        SCRIPT_NAME: expired-user-communications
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

Set `<current tag>` to the tag `cath-crons-purge-user-archive.yaml` uses on `master` when you raise the PR. The `$imagepolicy` marker must name the new policy below. If it names a policy that doesn't exist, Flux stops updating the tag without reporting an error.

`apps/cath/cath-crons-expired-user-communications/image-repo.yaml`:

```yaml
apiVersion: image.toolkit.fluxcd.io/v1
kind: ImageRepository
metadata:
  annotations:
    hmcts.github.com/image-registry: hmctsprod
  name: cath-crons-expired-user-communications
spec:
  image: hmctsprod.azurecr.io/cath/cath-crons
```

`apps/cath/cath-crons-expired-user-communications/image-policy.yaml`:

```yaml
apiVersion: image.toolkit.fluxcd.io/v1
kind: ImagePolicy
metadata:
  name: cath-crons-expired-user-communications
spec:
  imageRepositoryRef:
    name: cath-crons-expired-user-communications
```

Register both in `apps/cath/automation/kustomization.yaml`, after the purge-user-archive entries:

```yaml
  - ../cath-crons-expired-user-communications/image-repo.yaml
  - ../cath-crons-expired-user-communications/image-policy.yaml
```

These match `apps/cath/cath-crons-purge-user-archive/image-repo.yaml` and `image-policy.yaml` on `master` (checked 2026-12-16). Copy the purge-user-archive `image-policy.yaml` again when you raise the PR, in case a tag filter has been added since.

Per-cluster schedule patches, `apps/cath/cath-crons-expired-user-communications/<env>/00.yaml`:

```yaml
apiVersion: helm.toolkit.fluxcd.io/v2
kind: HelmRelease
metadata:
  name: cath-crons-expired-user-communications
spec:
  values:
    job:
      schedule: "0 2 1-31/2 * *"
```

and `<env>/01.yaml`, which is the same except for:

```yaml
      schedule: "0 2 2-30/2 * *"
```

The chart sets `disableActiveClusterCheck: true`, so the job runs in both clusters. The odd/even split is the #918 pattern: cluster `00` runs at 02:00 UTC on odd days and `01` on even days, so each environment gets one run a day at 02:00 UTC.

## Kustomizations

- `apps/cath/<env>/base/kustomization.yaml`: add `- ../../cath-crons-expired-user-communications/cath-crons-expired-user-communications.yaml` to `resources`.
- `apps/cath/<env>/00/kustomization.yaml` and `/01/kustomization.yaml`: add a `patches:` entry for `../../cath-crons-expired-user-communications/<env>/<cluster>.yaml`.

Environments: use the same ones as `cath-crons-purge-user-archive` (aat, demo, perftest, prod in #918). The release name is 38 characters, which is within the 52-character CronJob name limit.

**Staging:** `apps/cath` on `master` has no `stg` directory (checked 2026-12-16). Its environments are aat, demo, perftest, prod and preview, and cath-service's staging runs on aat. Plan Clarification 4 and Task 15 put staging in scope, so the aat overlay (`apps/cath/aat/00`, `apps/cath/aat/01`) covers it. No separate stg overlay is needed. Do the first-run count on aat before you merge.

Check every changed overlay with `kubectl kustomize --load-restrictor LoadRestrictionsNone apps/cath/<env>/<cluster>`.

## Verification after merge (Task 15)

```sh
kubectl -n cath get cronjob cath-crons-expired-user-communications
kubectl -n cath create job --from=cronjob/cath-crons-expired-user-communications manual-1
kubectl -n cath logs job/manual-1
```

You should see a line like `[ExpiredUserCommunications] Deleted N user_communication rows last updated before <ISO>`, and the job should finish as `Complete`.
