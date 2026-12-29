import { describe, expect, it } from "vitest";
import { buildOgCathIndex } from "./og-cath-index.js";
import { resolveMediaCreateRequester } from "./requester.js";

const ADMIN = { userProvenance: "SSO", userProvenanceId: "entra-oid-1" };

function ogAccount(roles: string, overrides = {}) {
  return { userId: "og-admin-1", userProvenance: "SSO", provenanceUserId: "entra-oid-1", roles, subscriptions: [], ...overrides };
}

describe("resolveMediaCreateRequester", () => {
  it.each(["SYSTEM_ADMIN", "INTERNAL_ADMIN_CTSC", "INTERNAL_SUPER_ADMIN_CTSC"])("should give the OG CaTH user ID of an admin found as %s", (roles) => {
    expect(resolveMediaCreateRequester(ADMIN, buildOgCathIndex([ogAccount(roles)]))).toEqual({ kind: "og-admin", ogUserId: "og-admin-1" });
  });

  it("should refuse an admin who is not in OG CaTH", () => {
    expect(resolveMediaCreateRequester(ADMIN, buildOgCathIndex([ogAccount("SYSTEM_ADMIN", { provenanceUserId: "someone-else" })]))).toEqual({
      kind: "not-og-admin"
    });
  });

  it.each(["INTERNAL_ADMIN_LOCAL", "INTERNAL_SUPER_ADMIN_LOCAL", "VERIFIED"])("should refuse an admin found in OG CaTH with the role %s", (roles) => {
    expect(resolveMediaCreateRequester(ADMIN, buildOgCathIndex([ogAccount(roles)]))).toEqual({ kind: "not-og-admin" });
  });

  it("should match on the SSO identity only, not the same ID under another provenance", () => {
    expect(resolveMediaCreateRequester(ADMIN, buildOgCathIndex([ogAccount("SYSTEM_ADMIN", { userProvenance: "PI_AAD" })]))).toEqual({
      kind: "not-og-admin"
    });
  });

  it("should take the admin row when OG CaTH holds the identity twice", () => {
    // Arrange
    const index = buildOgCathIndex([ogAccount("INTERNAL_ADMIN_LOCAL", { userId: "og-local" }), ogAccount("SYSTEM_ADMIN", { userId: "og-system" })]);

    // Act & Assert
    expect(resolveMediaCreateRequester(ADMIN, index)).toEqual({ kind: "og-admin", ogUserId: "og-system" });
  });

  it.each([
    { name: "no longer in AI CaTH", admin: null },
    { name: "not an SSO user in AI CaTH", admin: { userProvenance: "PI_AAD", userProvenanceId: "entra-oid-1" } },
    { name: "without a provenance ID", admin: { userProvenance: "SSO", userProvenanceId: "" } }
  ])("should refuse an admin $name", ({ admin }) => {
    expect(resolveMediaCreateRequester(admin, buildOgCathIndex([ogAccount("SYSTEM_ADMIN")]))).toEqual({ kind: "not-og-admin" });
  });

  it("should refuse an OG CaTH admin row with no user ID", () => {
    expect(resolveMediaCreateRequester(ADMIN, buildOgCathIndex([ogAccount("SYSTEM_ADMIN", { userId: undefined })]))).toEqual({ kind: "not-og-admin" });
  });
});
