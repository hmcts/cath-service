# #1510 Tasks

## Implementation Tasks

- [x] `libs/azure-blob/src/blob-client.ts`: pass `MANAGED_IDENTITY_CLIENT_ID || undefined`, build `DefaultAzureCredential` once per process, and log the selected auth mode once (no secrets)
- [x] `libs/azure-blob/src/blob-client.test.ts`: add `vi.resetModules()` and the credential-selection tests (TS-1). Confirm coverage >80%
- [x] `apps/web/helm/values.yaml` and `apps/api/helm/values.yaml`: remove the `storageaccount-connection-string` mapping, keep `storageaccount-name`
- [x] `helm/cath-service/values.preview.template.yaml`: remove the web connection-string keyVaults entry, `MANAGED_IDENTITY_CLIENT_ID`, and the per-PR `AZURE_STORAGE_ACCOUNT_NAME`/`AZURE_STORAGE_ACCOUNT_KEY` secretRefs (web and api)
- [x] `helm/cath-service/values.template.yaml`: remove `MANAGED_IDENTITY_CLIENT_ID` (web and api)
- [x] `docs/ARCHITECTURE.md`: add a "Blob Storage authentication" section
- [ ] Run `yarn lint:fix` and `yarn test` from the root. Confirm the Helm values parity test passes
- [ ] TS-2: on the PR preview, check the mounts and the auth-mode log, the E2E suite, a web upload/view and an api `POST /publication`/view, and that there are no identity or storage errors
- [ ] Merge
- [ ] TS-3: in aat, demo, perftest and prod, check the mounts and the auth-mode log, plus one upload and one download
- [ ] Update issue #1510 to drop the shared-key/secret-removal DoD and the staged rollout
