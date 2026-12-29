# #1067: ITHC: enable the ithc environment (blocked until 2026-12-21 by Key Vault purge protection)

**State:** OPEN
**Assignees:** junaidiqbalmoj
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-09-23T12:44:26Z
**Updated:** 2026-12-29T09:38:28Z

## Description

## Context

#1019 provisioned demo, ithc and perftest. **aat, demo and perftest are applied and working. ithc is parked.**

ithc is excluded from the `environments` list in `workflow.main.yml` and `workflow.preview.yml`. Everything else needed for it is already in place — the per-environment lookups in `stage.infrastructure.yml` carry the correct values, and `workflow.ithc.yml` exists.

## Why it is blocked

`cath-ithc` — the application Key Vault the pods mount — cannot be created, because the name is held by a soft-deleted vault in subscription `ba71a911-e0d6-4776-a1a6-079af1df7139` (the SDS-era ithc subscription):

```
name:                   cath-ithc
deletionDate:           2026-09-22
scheduledPurgeDate:     2026-12-21
purgeProtectionEnabled: true
```

Key Vault names are globally unique, and purge protection cannot be disabled once enabled, so **nobody — including PlatOps — can free this name before 21 December 2026.**

Renaming the vault instead is disproportionate: the base chart derives the name as `{keyVaults key}-{global.environment}`, and that key is shared by every environment and also sets the CSI mount path. Renaming for ithc alone needs either a per-environment values template or a duplicated `keyVaults` entry, both duplicating the 17-secret list that `apps/web/helm/values.yaml.test.ts` guards.

## ithc belongs in DCD-CNP-QA, not DCD-CNP-DEV

Established while debugging, and already encoded in the `stage.infrastructure.yml` lookups:

- `core-infra-vnet-ithc` is in DCD-CNP-QA (`7a4e3bd5-…`). With app resources in DEV, the Redis private endpoint fails with `InvalidResourceReference` — Azure rejects the cross-subscription vnet reference.
- `managed-identities-ithc-rg` does not exist in DEV, so the `cath-ithc-mi` managed identity fails with `ResourceGroupNotFound`. demo and aat pass only because their equivalents exist.

## Two more names are blocked

`cath-bootstrap-ithc` and `cath-tp-ithc` are currently **alive** in DCD-CNP-DEV, created by #1019's first apply with `purge_protection_enabled = true` (the `cnp-module-key-vault` default, which HMCTS policy does not permit overriding). Since ithc moves to QA, those names are needed there, and the only way to free them is deletion plus 90 days.

**Suggested: delete them now** so their clocks run alongside `cath-ithc`'s. All three names would then be free around 21–23 December and ithc can be built in QA with no renames at all. Deleting later only pushes the date out.

Note `cath-tp-{env}` is read by the application via `THIRD_PARTY_KEY_VAULT` in `apps/web/helm/values.yaml`, so any rename would have to be mirrored there — another reason to wait for the names rather than rename.

## To do, on or after 2026-12-21

- [ ] Confirm `cath-ithc` is purgeable, and purge it in `ba71a911-…`
- [ ] Confirm `cath-bootstrap-ithc` and `cath-tp-ithc` names are free (delete them now if not already done, so the window elapses in parallel)
- [ ] Add `ithc` back to `environments` in `workflow.main.yml` and `workflow.preview.yml` — the lookups already point it at DCD-CNP-QA and the `qa` state store
- [ ] Confirm `managed-identities-ithc-rg` exists in DCD-CNP-QA
- [ ] Delete the orphaned ithc resources left in DCD-CNP-DEV: resource groups `cath-ithc`, `cath-data-ithc`, `cath-cache-ithc`, and the state blob `cath-service/ithc/terraform.tfstate` in `mgmtstatestorenonprod`
- [ ] Verify the apply, then follow the same post-apply steps as the other environments: seed the 22 application secrets into `cath-ithc`, Flux overlay (#1069), deploy wiring (#1082), DNS (#1083)

## Lesson worth recording

In this estate, **deleting a Key Vault costs you its name for 90 days.** Purge protection is on by default via `cnp-module-key-vault` and cannot be turned off for non-prod. Only delete a vault when you are content not to reuse its name for three months. All three blocked names here are the result of deletions made during #1019 cleanup.



## Comments

### Comment by junaidiqbalmoj on 2026-10-22T11:47:23Z
## Status update (2026-10-22)

Checked with `az keyvault list-deleted` and the Key Vault name-availability API.

**All three names are now soft-deleted.** The two DCD-CNP-DEV vaults were deleted as suggested above, so all three purge windows are now running:

| Vault | Soft-deleted in | Name free on |
|---|---|---|
| `cath-ithc` | `ba71a911-…` (DTS-SHAREDSERVICES-ITHC) | 2026-12-21 |
| `cath-bootstrap-ithc` | DCD-CNP-DEV | **2026-12-23** |
| `cath-tp-ithc` | DCD-CNP-DEV | **2026-12-23** |

So the effective unblock date is **23 December**, not 21 December. Re-enabling ithc on the 21st would still fail on the bootstrap and third-party vaults.

**Before re-enabling ithc**, check it can't land in DCD-CNP-DEV again. That is how these two vaults ended up there in #1019's first apply.
- [ ] `stage.infrastructure.yml` still maps `ithc` to `DCD-CNP-QA` for both the `az account set` step and the `subscription` input, and to the `qa` state store.
- [ ] Before the first ithc apply, the plan shows every new resource in `7a4e3bd5-…` (DCD-CNP-QA) and nothing in `1c4f0704-…` (DCD-CNP-DEV).

**Decision:** wait for the names to free up rather than renaming the ITHC vaults (e.g. `cath-ithc-kv`) or pointing ITHC at `cath-aat`. Sharing `cath-aat` is not an option: Terraform writes un-prefixed secrets (`postgres-url`, `redis-url`, `redis-access-key`, `storageaccount-connection-string`, …) into the app vault, so ithc's apply would overwrite aat's.


