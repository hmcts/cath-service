import { findOgUsers, type OgCathIndex } from "./og-cath-index.js";

// The OG CaTH roles PIP lets create a PI_AAD verified user (AccountAuthorisationService userCanCreateAccount, with
// SYSTEM_ADMIN added by hmcts/pip-account-management#653)
const MEDIA_CREATE_REQUESTER_ROLES = new Set(["SYSTEM_ADMIN", "INTERNAL_ADMIN_CTSC", "INTERNAL_SUPER_ADMIN_CTSC"]);
// Every admin signs in to both CaTHs through SSO, with their Entra object ID as the provenance ID
const ADMIN_PROVENANCE = "SSO";

// The x-requester-id for PI_AAD creates: the OG CaTH account of the admin who started the run, found in the run's one
// OG CaTH read, so it costs no PIP call. admin is their AI CaTH sign-in identity, or null when AI CaTH no longer has it.
export function resolveMediaCreateRequester(admin: AdminIdentity | null, index: OgCathIndex): MediaCreateRequester {
  if (!admin || admin.userProvenance !== ADMIN_PROVENANCE || !admin.userProvenanceId) return { kind: "not-og-admin" };

  const ogAdmin = findOgUsers(index, ADMIN_PROVENANCE, admin.userProvenanceId).find(
    (entry) => entry.userId && entry.roles && MEDIA_CREATE_REQUESTER_ROLES.has(entry.roles)
  );
  return ogAdmin?.userId ? { kind: "og-admin", ogUserId: ogAdmin.userId } : { kind: "not-og-admin" };
}

export interface AdminIdentity {
  userProvenance: string;
  userProvenanceId: string;
}

export type MediaCreateRequester = { kind: "og-admin"; ogUserId: string } | { kind: "not-og-admin" };
