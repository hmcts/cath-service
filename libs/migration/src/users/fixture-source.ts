import type { SourceUser, UserSource, UserSourceFilter } from "./source.js";

// Every fixture provenance ID starts with this, so E2E cleanup (libs/test-support migration-runs route) can find
// the users a fixture run created. Keep the two in step.
export const FIXTURE_PROVENANCE_ID_PREFIX = "E2E_MIGRATION_";

// A location ID that no environment seeds, to exercise LOCATION_NOT_FOUND
const MISSING_LOCATION_ID = "999999999";

// Static, deterministic data in the shape of GET /migration-support/account. createdDate is not in the contract:
// OG CaTH filters users who have never signed in on it, so the fixture keeps it only to filter the same way.
const FIXTURE_USERS: FixtureUser[] = [
  {
    createdDate: "2025-01-10",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000001",
      userProvenance: "PI_AAD",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}verified-media`,
      email: "e2e-migration-verified@test.hmcts.net",
      roles: "VERIFIED",
      forenames: "Ellis",
      surname: "Example",
      lastVerifiedDate: "2026-01-15T09:00:00Z",
      lastSignedInDate: "2026-01-15T09:00:00Z",
      subscriptions: [
        { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1", locationName: "Oxford Combined Court Centre" },
        { channel: "EMAIL", searchType: "CASE_NUMBER", searchValue: "E2E-MIG-001", caseNumber: "E2E-MIG-001", caseName: "E2E Migration v Fixture" }
      ],
      subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] }
    }
  },
  {
    createdDate: "2025-02-01",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000002",
      userProvenance: "CFT_IDAM",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}cft-professional`,
      email: "e2e-migration-cft@test.hmcts.net",
      roles: "VERIFIED",
      forenames: "Casey",
      surname: "Professional",
      lastSignedInDate: "2026-03-10T14:30:00Z",
      subscriptions: [
        { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: MISSING_LOCATION_ID, locationName: "Closed court" },
        { channel: "EMAIL", searchType: "CASE_NAME", searchValue: "E2E Smith v Jones", caseName: "E2E Smith v Jones" },
        { channel: "API_COURTEL", searchType: "LOCATION_ID", searchValue: "2" }
      ],
      subscriptionListType: { listType: ["CIVIL_DAILY_CAUSE_LIST", "E2E_UNKNOWN_LIST"], listLanguage: ["ENGLISH", "WELSH"] }
    }
  },
  {
    createdDate: "2025-06-01",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000003",
      userProvenance: "PI_AAD",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}never-signed-in`,
      email: "e2e-migration-never-signed-in@test.hmcts.net",
      roles: "VERIFIED",
      forenames: "Never",
      surname: "Signedin",
      subscriptions: [
        { channel: "EMAIL", searchType: "LIST_TYPE", searchValue: "CIVIL_DAILY_CAUSE_LIST" },
        { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "2", locationName: "Birmingham Civil and Family Justice Centre" }
      ]
    }
  },
  {
    createdDate: "2024-05-05",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000004",
      userProvenance: "THIRD_PARTY",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}third-party`,
      email: "e2e-migration-third-party@test.hmcts.net",
      roles: "GENERAL_THIRD_PARTY",
      lastSignedInDate: "2026-01-20T08:00:00Z",
      subscriptions: [{ channel: "API_COURTEL", searchType: "LOCATION_ID", searchValue: "1" }]
    }
  },
  {
    createdDate: "2024-07-01",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000005",
      userProvenance: "PI_AAD",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}super-admin`,
      email: "e2e-migration-super-admin@test.hmcts.net",
      roles: "INTERNAL_SUPER_ADMIN_CTSC",
      forenames: "Super",
      surname: "Admin",
      lastSignedInDate: "2026-02-14T10:00:00Z",
      subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" }]
    }
  },
  {
    createdDate: "2024-09-01",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000006",
      userProvenance: "SSO",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}sso-admin`,
      email: "e2e-migration-sso-admin@test.hmcts.net",
      roles: "INTERNAL_ADMIN_LOCAL",
      forenames: "Sso",
      surname: "Admin",
      lastSignedInDate: "2026-02-01T12:00:00Z",
      subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" }]
    }
  },
  {
    createdDate: "2025-03-03",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000007",
      userProvenance: "PI_AAD",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}shared-email-b2c`,
      email: "e2e-migration-shared@test.hmcts.net",
      roles: "VERIFIED",
      forenames: "Shared",
      surname: "Media",
      lastSignedInDate: "2026-04-01T09:00:00Z",
      subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "2" }]
    }
  },
  {
    createdDate: "2025-03-04",
    user: {
      userId: "e2e00000-0000-4000-8000-000000000008",
      userProvenance: "CFT_IDAM",
      provenanceUserId: `${FIXTURE_PROVENANCE_ID_PREFIX}shared-email-cft`,
      email: "E2E-Migration-Shared@test.hmcts.net",
      roles: "VERIFIED",
      forenames: "Shared",
      surname: "Professional",
      lastSignedInDate: "2025-11-20T16:00:00Z",
      subscriptions: [{ channel: "EMAIL", searchType: "CASE_NUMBER", searchValue: "E2E-MIG-002", caseNumber: "E2E-MIG-002" }]
    }
  }
];

export function createFixtureUserSource(): UserSource {
  return {
    fetchUsers: async (filter) => FIXTURE_USERS.filter((fixture) => isInRange(fixture, filter)).map(({ user }) => structuredClone(user))
  };
}

// Inclusive, on the last signed in date, or the created date for a user who has never signed in, as OG CaTH does
function isInRange({ user, createdDate }: FixtureUser, { lastSignedInFrom, lastSignedInTo }: UserSourceFilter): boolean {
  const date = (user.lastSignedInDate ?? createdDate).slice(0, 10);
  return (!lastSignedInFrom || date >= lastSignedInFrom) && (!lastSignedInTo || date <= lastSignedInTo);
}

interface FixtureUser {
  createdDate: string;
  user: SourceUser;
}
