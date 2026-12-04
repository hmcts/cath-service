import type { CleanupCriteria } from "@hmcts/test-data-cleanup";

export interface LocationMetadataSession {
  locationMetadata?: {
    locationId: number;
    locationName: string;
    locationWelshName: string;
    operation?: "created" | "updated" | "deleted";
  };
  locationMetadataSearchErrors?: Array<{ text: string; href: string }>;
}

export interface JurisdictionDataSession {
  jurisdictionData?: {
    id: number;
    type: "Jurisdiction" | "Sub-Jurisdiction" | "Region";
    name: string;
    welshName: string;
    jurisdictionId?: number;
  };
  jurisdictionDataErrors?: Array<{ text: string; href: string }>;

  locationJurisdiction?: {
    locationId: number;
    locationName: string;
    locationWelshName: string;
  };
  locationJurisdictionSearchErrors?: Array<{ text: string; href: string }>;
}

export interface TestDataCleanupSession {
  testDataCleanup?: {
    criteria: CleanupCriteria;
  };
  // Approve and reject refusals, and a run whose result could not be saved, are shown on the request page after a redirect
  testDataCleanupErrors?: TestDataCleanupRefusal[];
  testDataCleanupNotice?: "rejected" | "withdrawn";
}

export type TestDataCleanupRefusal = "self-approval" | "not-pending" | "counts-increased" | "completion-not-recorded";
