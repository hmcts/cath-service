# #1510: Use managed identity for Azure Blob Storage in deployed environments — Technical Plan

TEMPLATE SOURCE: n/a

Ticket format: full. This is a config and auth change. It adds no pages, API endpoints or database schema.

## Scope (agreed 2026-11-30)

- Deployed web and api authenticate to `cathsa<env>` with the `cath` managed identity only, with no key material available to fall back to.
- Prove it in the PR's preview deployment, then merge. Every environment switches on merge. There is no staged rollout.
- **Shared-key access stays enabled** on the account, and the `storageaccount-connection-string` Key Vault secret stays. This is a deliberate decision: it keeps a fallback and stops this ticket touching Terraform. The ticket's DoD item "Shared-key access is disabled … secret is removed" is **dropped**, and the ticket should be updated to match.
- Local dev (Azurite) and nightly CI keep their connection strings, unchanged.

## 1. Technical Approach

The managed identity already has what it needs:
- `infrastructure/storage.tf` passes `managed_identity_object_id = module.key_vault.managed_identity_objectid[0]` with `role_assignments = ["Storage Blob Data Contributor"]`. At the pinned commit `07f5c426`, `cnp-module-storage-account` creates an `azurerm_role_assignment` scoped to the storage account from those inputs (`main.tf:137`).
- `libs/azure-blob/src/blob-client.ts` already has a `DefaultAzureCredential` path. It is the last in the order: connection string, then account key, then managed identity.
- The web and api pods already run under workload identity through the `cath` service account. That is how they mount Key Vault. The webhook injects `AZURE_CLIENT_ID` (the `cath-<env>-mi` client ID), which `DefaultAzureCredential` picks up. Previews use the aat identity, which has the same role on `cathsaaat`.

So the switch is: stop giving deployed pods a connection string or key. With neither present, the client can't fall back to keys, and a managed-identity failure surfaces as an error instead of silently using a key.

The one code fix needed: the pipeline templates set `MANAGED_IDENTITY_CLIENT_ID: "${MANAGED_IDENTITY_CLIENT_ID}"`, but nothing exports that variable, so pods get `""`. `@azure/identity` treats `""` as a value, not as missing. It works today only because `WorkloadIdentityCredential` runs earlier in the chain. Normalise `""` to `undefined` and remove the dead template lines, so the identity comes from `AZURE_CLIENT_ID` without relying on that order.

## 2. Implementation Details

### 2.1 `libs/azure-blob/src/blob-client.ts`

- Keep the credential order (local and CI depend on the connection string winning).
- Pass `managedIdentityClientId: process.env.MANAGED_IDENTITY_CLIENT_ID || undefined`.
- Build the `DefaultAzureCredential` once per process and reuse it. The client is currently built on every blob call, and a fresh credential has an empty token cache, so every upload or download would otherwise do a token exchange with Entra ID.
- Log which auth mode was selected (`connection-string`, `shared-key` or `managed-identity`) once per process, with no secret values. This is how the preview check proves there is no fallback to keys.

### 2.2 `libs/azure-blob/src/blob-client.test.ts`

A `describe("credential selection")` block (see TS-1). Add `vi.resetModules()` in `beforeEach`, because the credential is memoised.

### 2.3 Helm

| File | Change |
|---|---|
| `apps/web/helm/values.yaml` (l.102-103) | Remove `storageaccount-connection-string` → `AZURE_STORAGE_CONNECTION_STRING`. Keep `storageaccount-name`. |
| `apps/api/helm/values.yaml` (l.36-37) | Same. |
| `helm/cath-service/values.preview.template.yaml` | web keyVaults (l.118-119): remove the connection-string entry. The parity test `apps/web/helm/values.yaml.test.ts` requires this list to match `values.yaml`. web and api env: remove `MANAGED_IDENTITY_CLIENT_ID` (l.35, l.131) and the `AZURE_STORAGE_ACCOUNT_NAME` / `AZURE_STORAGE_ACCOUNT_KEY` secretRefs to the per-PR ASO account (l.53-57, l.145-149). The Key Vault mount `storageaccount-name` (`cathsaaat`) already overrides that name, so the per-PR account is never used. Removing the key matters: otherwise the api would build a shared-key credential for `cathsaaat` with the wrong key and get 403s. |
| `helm/cath-service/values.template.yaml` (l.54, l.63) | Remove `MANAGED_IDENTITY_CLIENT_ID`. |

Not in scope: the unused per-PR ASO storage account (`blobstorage:` in the preview template, `templates/blobstorage.yaml`). It can be removed in a follow-up.

### 2.4 Docs

Add a short "Blob Storage authentication" section to `docs/ARCHITECTURE.md` covering:
- the credential order
- that deployed environments use the `cath` MI through workload identity
- that local and CI use the Azurite connection string
- that shared keys stay enabled on purpose, as a fallback

### 2.5 Not changing

`infrastructure/` (shared keys and the secret stay), `apps/web/.env.example`, `.github/workflows/nightly.yml`, `values.dev.yaml`.

## 3. Error Handling & Edge Cases

- **Managed identity fails at runtime, not at start-up.** The client is built on first blob use. The preview E2E run and the manual checks (TS-2) exercise upload and download before merge.
- **No fallback to keys.** With no connection string or key mounted, a token failure throws (`CredentialUnavailableError` or a 403). That is the intended behaviour, and the auth-mode log line makes the path visible.
- **api tenant.** `apps/api/helm/values.yaml` maps `app-tenant-id` to `AZURE_TENANT_ID`, which overrides the tenant the webhook injects. If that isn't the MI's tenant, api uploads fail while web works. The preview test covers this, because the preview api runs the same way.
- **Only the aat identity is tested before merge.** Preview proves the code path and workload identity. The demo, perftest and prod identities rely on the same Terraform grant, which is present in every environment. After merge, check one upload and one download per environment.
- **Rollback.** Restore the two `storageaccount-connection-string` mappings and redeploy. The secret and shared keys are still there, so this is a Helm-only revert.

## 4. Acceptance Criteria Mapping

| DoD item | Satisfied by | Verified by |
|---|---|---|
| Deployed web and api have no `AZURE_STORAGE_CONNECTION_STRING` or `AZURE_STORAGE_ACCOUNT_KEY`. Uploads, downloads and flat-file viewing use the MI. | 2.3 Helm changes, 2.1 client ID fix | TS-2 in preview. Post-merge check per environment (TS-3). Secrets are CSI-mounted files copied into `process.env` at start-up, so check `ls /mnt/secrets/cath/` rather than `env` |
| Local (Azurite) and nightly CI unchanged | No change to their config. Order unchanged | TS-1 (connection string wins). Nightly passes |
| ~~Shared keys disabled, secret removed~~ | **Dropped: shared keys stay enabled on purpose** | — |
| `libs/azure-blob` coverage >80% incl. selection order | TS-1 | `yarn test --coverage` in `libs/azure-blob` |
| `docs/ARCHITECTURE.md` explains storage auth | 2.4 | PR review |

## 5. Test Scenarios

- **TS-1: Credential selection (unit).**
  - a connection string beats a key and the MI
  - a key beats the MI
  - with only the account name set, `DefaultAzureCredential` is used with `managedIdentityClientId: undefined`
  - `MANAGED_IDENTITY_CLIENT_ID` is passed through when set, and `""` becomes `undefined`
  - the credential is built once across calls
  - with no account name, the client throws
- **TS-2: Preview on managed identity.** On the PR's preview deployment:
  - `/mnt/secrets/cath/` in the web and api pods has no `AZURE_STORAGE_CONNECTION_STRING`, and there is no `AZURE_STORAGE_ACCOUNT_KEY`
  - the logs show `managed-identity` as the auth mode
  - the E2E suite passes, including `flat-file-viewing.spec.ts`
  - a manual upload through admin, then viewing it publicly, works (web)
  - `POST /publication`, then viewing it, works (api)
  - no `@azure/identity` or storage errors appear in the logs
- **TS-3: Post-merge check.** In aat, demo, perftest and prod, the same mount and log check, plus one upload and one download.

## 6. CLARIFICATIONS NEEDED

- **Update the ticket**: drop the shared-key/secret-removal DoD item and the staged-rollout scope line, so the ticket matches this plan.
- **ithc** isn't deployed yet (#1067/#1082). It picks up the change from the chart when it is. OK to leave it out of TS-3?
