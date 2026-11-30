# #1510: Use managed identity for Azure Blob Storage in deployed environments

**State:** OPEN
**Assignees:** josh-uk
**Author:** josh-uk
**Labels:** 
**Created:** 2026-11-17T10:04:49Z
**Updated:** 2026-11-27T14:29:32Z

## Description

## 1. Goal
**System/Component:** Azure Blob Storage (`cathsa<env>`), `libs/azure-blob`, web and api Helm charts, Terraform
**Objective:** In every deployed environment, authenticate to the storage account with the `cath` managed identity instead of the account-key connection string. Local development and CI keep using a connection string (Azurite).

## 2. Technical Context
Everything needed for managed identity is already provisioned, but none of it is used:

- `infrastructure/storage.tf` grants the `cath` managed identity (`module.key_vault.managed_identity_objectid[0]`) **Storage Blob Data Contributor** on the account.
- `libs/azure-blob/src/blob-client.ts` (`createBlobServiceClient`) already has a `DefaultAzureCredential` path.

That path is never reached, because the client takes the first credential it finds:
1. `AZURE_STORAGE_CONNECTION_STRING`
2. `AZURE_STORAGE_ACCOUNT_KEY`
3. `DefaultAzureCredential` (managed identity)

The connection string is present everywhere:
- `apps/web/helm/values.yaml` and `apps/api/helm/values.yaml` map the Key Vault secret `storageaccount-connection-string`, which Terraform builds from the primary access key, to `AZURE_STORAGE_CONNECTION_STRING`. This applies in every environment, including prod. Neither chart has per-environment values files, and `cnp-flux-config` `apps/cath/` overrides none of this.
- Previews also set `AZURE_STORAGE_ACCOUNT_KEY` (`helm/cath-service/values.preview.template.yaml`).
- Shared-key access is still enabled on the account.

Microsoft recommends Entra ID over shared keys for Blob Storage, and recommends turning shared-key access off once nothing uses it.

The Redis move to Azure Managed Redis with managed identity is handled separately in #697. This ticket covers storage only.

## 3. Scope of Work
- [ ] Remove the `storageaccount-connection-string` → `AZURE_STORAGE_CONNECTION_STRING` mapping from `apps/web/helm/values.yaml` and `apps/api/helm/values.yaml`. Keep `storageaccount-name` → `AZURE_STORAGE_ACCOUNT_NAME`, so the client falls through to `DefaultAzureCredential`.
- [ ] Work out how the client ID reaches `DefaultAzureCredential` in AKS. `blob-client.ts` passes `managedIdentityClientId: process.env.MANAGED_IDENTITY_CLIENT_ID`, but nothing sets that variable today. Either rely on the `AZURE_CLIENT_ID` that workload identity injects through the `cath` service account, or set the variable explicitly.
- [ ] Previews: they run under the aat identity. Either switch them to managed identity as well (remove `AZURE_STORAGE_ACCOUNT_KEY` and the connection string from `values.preview.template.yaml`), or record why they stay on the key.
- [ ] Roll out to aat first, then demo, perftest and ithc, then prod.
- [ ] After a soak period, set `shared_access_key_enabled = false` on the account (through `cnp-module-storage-account` if it supports it) and delete the `storageaccount-connection-string` Key Vault secret. This is a separate PR from the switch, so the switch can be rolled back by restoring the Helm mapping.
- [ ] Keep local and CI unchanged: `apps/web/.env.example` (Azurite connection string) and `.github/workflows/nightly.yml` (`UseDevelopmentStorage=true`) still use a connection string.

## 4. Implementation Details
* **Service:** cath-service web and api. Crons don't use blob storage.
* **Code:** `libs/azure-blob` already supports managed identity, so the code change is expected to be little or none beyond the client-ID decision. Users of `@hmcts/azure-blob` include `libs/publication`, `libs/public-pages`, `libs/admin-pages`, `libs/api`, `libs/notifications`, `libs/excel-generation` and the list-type libs.
* **Dependency:** none. This can run alongside #697.
* **Impacted Areas:**
  * `infrastructure/storage.tf` (only for the final shared-key and secret removal)
  * both Helm charts and the preview template
  * the PIM roles for `DTS CaTH Prod` on prod storage, which should not change
* **E2E:** deployed E2E tests go through the test-support API, not directly to storage (`e2e-tests/tests/flat-file-viewing.spec.ts`), so they are not affected.

## 5. Definition of Done (Technical)
* [ ] In aat, demo, perftest, ithc and prod, web and api pods have no `AZURE_STORAGE_CONNECTION_STRING` or `AZURE_STORAGE_ACCOUNT_KEY`. Uploads, downloads and flat-file viewing work through the `cath` managed identity.
* [ ] Local development (Azurite) and the nightly CI work unchanged with a connection string.
* [ ] Shared-key access is disabled on `cathsa<env>`, and the `storageaccount-connection-string` secret is removed.
* [ ] Unit test coverage for `libs/azure-blob` is >80%, including the credential selection order.
* [ ] `docs/ARCHITECTURE.md` explains how storage authentication works.

## 6. Security & Risks
* **Missing client ID.** If the client ID doesn't reach `DefaultAzureCredential`, blob calls fail at runtime, not at start-up. Verify on aat with an upload and a download before promoting.
* **Turning off shared keys.** This breaks anything that still uses the key, including people or tools outside the apps, such as Storage Explorer with keys or scripts. Check for other key users before the final PR.
* **Rollback** is restoring the Helm mapping until the final PR. After the final PR, rollback needs a Terraform apply.


## Comments

No comments on this issue.
