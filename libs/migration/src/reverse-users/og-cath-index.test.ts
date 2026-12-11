import { describe, expect, it } from "vitest";
import { buildOgCathIndex, findOgUsers } from "./og-cath-index.js";

const OG_USERS = [
  {
    userId: "og-1",
    userProvenance: "CFT_IDAM",
    provenanceUserId: "cft-1",
    email: "person@example.com",
    roles: "VERIFIED",
    lastSignedInDate: "2001-01-05T09:00:00Z",
    lastVerifiedDate: "2001-01-02T09:00:00Z",
    subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" }],
    subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] }
  },
  { userId: "og-2", userProvenance: "SSO", provenanceUserId: "entra-1", roles: "SYSTEM_ADMIN", subscriptions: null }
];

describe("og-cath-index", () => {
  it("should index by provenance and provenance ID, with the role, sign-in and verified dates, subscription keys and list types", () => {
    // Act
    const index = buildOgCathIndex(OG_USERS);

    // Assert
    expect(findOgUsers(index, "CFT_IDAM", "cft-1")).toEqual([
      {
        userId: "og-1",
        roles: "VERIFIED",
        lastSignedInDate: new Date("2001-01-05T09:00:00Z"),
        lastVerifiedDate: new Date("2001-01-02T09:00:00Z"),
        subscriptionKeys: new Set(["LOCATION_ID|1"]),
        listType: ["CIVIL_DAILY_CAUSE_LIST"],
        listLanguage: ["ENGLISH"]
      }
    ]);
    expect(findOgUsers(index, "SSO", "entra-1")).toMatchObject([{ roles: "SYSTEM_ADMIN", lastSignedInDate: null, subscriptionKeys: new Set() }]);
  });

  it("should keep every OG CaTH row for one identity, because pi_user has no unique constraint on it", () => {
    // Act
    const index = buildOgCathIndex([...OG_USERS, { ...OG_USERS[0], userId: "og-3" }]);

    // Assert
    expect(findOgUsers(index, "CFT_IDAM", "cft-1").map((entry) => entry.userId)).toEqual(["og-1", "og-3"]);
  });

  it("should leave out a user with no provenance", () => {
    expect(buildOgCathIndex([{ provenanceUserId: "x" }]).size).toBe(0);
  });

  it.each([
    { name: "another provenance", provenance: "CRIME_IDAM", id: "cft-1" },
    { name: "a different case", provenance: "CFT_IDAM", id: "CFT-1" },
    { name: "the email as the ID", provenance: "CFT_IDAM", id: "person@example.com" }
  ])("should not match $name: only the exact (provenance, provenance ID) matches", ({ provenance, id }) => {
    expect(findOgUsers(buildOgCathIndex(OG_USERS), provenance, id)).toEqual([]);
  });
});
