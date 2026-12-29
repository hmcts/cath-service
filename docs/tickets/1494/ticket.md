# #1494: Migration: LaunchDarkly kill switches so only one system sends emails, third party and Courtel notifications

**State:** OPEN
**Assignees:** alao-daniel
**Author:** junaidiqbalmoj
**Labels:** type:story
**Created:** 2026-11-16T13:11:37Z
**Updated:** 2026-11-30T09:57:20Z

## Description

While OG CaTH (PIP) and AI CaTH both run during the migration, only one of them should send outbound notifications, or subscribers will get duplicates. Add feature flags so each outbound channel can be turned off in AI CaTH independently and without a deployment.

Related: #1483, #1484, #1493, #1492.

## Flags (suggested names)
- `cath-send-subscription-emails`: GOV.UK Notify subscription and notification emails.
- `cath-send-third-party-publications`: pushes to third-party subscribers.
- `cath-send-courtel`: the Courtel push (`libs/legacy-third-party-fulfilment`).
- Other outbound emails, for example account and media-application emails, are to be confirmed in refinement: should they get their own flag or share the subscription-emails flag?

## How it works
- **Reuse the existing LaunchDarkly setup:**
  - LaunchDarkly is already used, in `libs/system-admin-pages/src/feature-flags/launch-darkly.ts` with the `CATH_LD_KEY` key.
  - Move this helper into a shared lib so `apps/api` and `apps/crons` can use it as well as `apps/web`.
  - Wire `CATH_LD_KEY` from Key Vault into the helm values for each app.
- **Where the checks go:** each sending point checks its flag just before it sends.
  - When a flag is off, the message is not sent, and this is logged and audited as "suppressed by flag", so the cut-over can be traced.
- **Default when LaunchDarkly is unavailable:**
  - The current helper returns `false` when it has no key or can't connect.
  - Agree in refinement which way each flag should fail. Suggestion: fail to "not send" until cut-over, then flip that default.
- **Cut-over:** turning a channel off in OG CaTH at the same moment it is turned on in AI CaTH is a runbook step. It is out of scope for this code change.

## Acceptance criteria
- Each channel (emails, third-party, Courtel) can be switched on or off in AI CaTH from LaunchDarkly for each environment, without a deployment.
- When a flag is off, nothing is sent on that channel, and the suppression is logged.
- The flags work in the web, API and crons apps.
- Unit tests cover the flag on, the flag off, and LaunchDarkly being unavailable.

## Comments

No comments on this issue.
