# PlatOps request: delete CaTH `cath-web` CNAMEs from the private ITHC zone

Ref: hmcts/cath-service#1083

## Request

Please delete these three CNAME record sets from the **private** DNS zone `ithc.platform.hmcts.net`:

| Record set | Current target |
|---|---|
| `cath-web` | `sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net` |
| `afdverify.cath-web` | `afdverify.sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net` |
| `sign-in.cath-web` | `sdshmcts-ithc-hjd8acedcyeygkgk.z01.azurefd.net` |

- Subscription: `DTS-CFTPTL-INTSVC`
- Resource group: `core-infra-intsvc-rg`
- Zone: `ithc.platform.hmcts.net` (private)

They are not in hmcts/azure-private-dns, so there is no PR for this. They need deleting by hand, for example:

```sh
for n in cath-web afdverify.cath-web sign-in.cath-web; do
  az network private-dns record-set cname delete \
    --subscription DTS-CFTPTL-INTSVC -g core-infra-intsvc-rg \
    -z ithc.platform.hmcts.net -n "$n" --yes
done
```

## Why

These records point at the SDS ITHC Front Door (`sdshmcts-ithc`), where CaTH is not deployed. The origin returns 502, and `sign-in.cath-web` never got a certificate. CaTH on ITHC now runs on CFT (`cft-ithc-01`) and is served as `cath.ithc.platform.hmcts.net` from the CFT Front Door. The matching SDS Front Door entries and public CNAMEs are being removed in:

- hmcts/sds-azure-platform: remove `cath-web` and `cath-web-b2c-sign-in` from `environments/ithc/ithc.tfvars` (step B)
- hmcts/azure-public-dns: remove `cath-web`, `afdverify.cath-web` and `sign-in.cath-web` from `environments/ithc/ithc.yml` (same PR that adds the new `cath` records; step C)

## Preconditions: do not delete until both are true

1. **The azure-public-dns `cath-web` removal (step C) has applied.** The public CNAMEs must be gone first.
2. **hmcts/cath-service#1118 has applied.** That change adds the Terraform-managed private `cath` and `cath-api` CNAMEs in hmcts/azure-private-dns.

## Why the order matters: the nightly sync

These three private records were not created by hand or by Terraform. They were copied from the public zone by the nightly private-zone sync in hmcts/azure-public-dns:

- Pipeline `sync-zones-pipeline.yml`, scheduled `cron: "0 3 * * *"` (03:00 every night)
- Script `scripts/sync-to-private-dns-zone.sh`. It copies every public CNAME that is missing from the private zone and never deletes anything (the delete code is commented out).

Their fingerprint matches the sync: TTL 3600 and no trailing dot, as produced by `az network private-dns record-set cname create`. Terraform-managed records such as `fact` have TTL 300 and a trailing dot.

That has two consequences:

1. **If you delete before step C applies**, the 03:00 sync recreates all three from the public zone.
2. **If you delete before #1118 applies**, the sync creates a private `cath` CNAME. The script checks whether a record already exists with a substring match (`scripts/sync-to-private-dns-zone.sh:81`):

   ```sh
   if ! echo "$existingPrivateRecords" | grep -q "$recordName" && ! $ignore_record; then
   ```

   Today the private `cath-web` and `afdverify.cath-web` names contain `cath` and `afdverify.cath`, so the sync skips the new public `cath` and `afdverify.cath` CNAMEs. Once the `cath-web` copies are gone, nothing masks them, and the next run copies `cath` (pointing at the CFT Front Door) and `afdverify.cath` into the private zone. #1118's Terraform apply would then fail with "already exists - to be managed via Terraform this resource needs to be imported". If #1118 has already created `cath`, the substring check finds it and the sync skips it. `afdverify.cath` is different: #1118 does not manage it, so the sync will copy it into the private zone either way. That is expected and harmless (perftest's private zone has the same sync-created `afdverify.cath`), and it should be left in place, because deleting it only means the sync recreates it the next night.

## Related problem in the sync config

The ITHC entry in `sync-zones-pipeline.yml` (line 82) points at `environments/ithc.yml`, which does not exist. The file is `environments/ithc/ithc.yml`:

```yaml
zones: '"[{\"dnsname\": \"ithc.platform.hmcts.net\", \"filename\": \"environments/ithc.yml\"}, ...]"'
```

The script takes the records to copy from the live public zone (`az network dns record-set list`) and reads the YAML file only for `syncPrivateDNS: false` opt-outs. With the wrong path, `yq` fails, the script has no `set -e` so it carries on, and any ITHC opt-out would be ignored. ITHC has no `syncPrivateDNS` entries today, so nothing changes yet, but it should be fixed. The sandbox entry (`environments/sandbox.yml`) has the same path bug, and sandbox does use opt-outs, so that one matters now.

## How we will check

After deletion, and again after the next 03:00 sync:

```sh
az network private-dns record-set list --subscription DTS-CFTPTL-INTSVC -g core-infra-intsvc-rg \
  -z ithc.platform.hmcts.net --query "[?contains(name,'cath')].{n:name,c:cnameRecord.cname,ttl:ttl}" -o table
```

Expected: no `cath-web*` names. The only CNAMEs left are `cath` and `cath-api` from #1118 (TTL 300, trailing dot) and the sync-created `afdverify.cath` (TTL 3600, no trailing dot), next to the pipeline's `cath-cath-service-ithc-*` A records.
