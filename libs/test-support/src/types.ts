export interface CreateLocationInput {
  locationId?: number;
  name: string;
  welshName: string;
  email?: string;
  contactNo?: string;
  regionIds?: number[];
  subJurisdictionIds?: number[];
  locationReferences?: LocationReferenceInput[];
}

export interface LocationReferenceInput {
  provenance: string;
  provenanceLocationId?: string;
  provenanceLocationType?: string;
}

export interface CreateUserInput {
  email: string;
  firstName: string;
  surname: string;
  userProvenance?: string;
  userProvenanceId?: string;
  role?: string;
  // ISO dates, so the reverse migration E2E spec (#1492) can seed users into a date range no other spec uses
  createdDate?: string;
  lastSignedInDate?: string;
  lastVerifiedDate?: string;
  // List types by their stable name, never the per-environment ID
  listTypeNames?: string[];
  listLanguage?: string[];
}

export interface CreateSubscriptionInput {
  userId: string;
  searchType: string;
  searchValue: string;
  dateAdded?: string;
  caseName?: string;
  caseNumber?: string;
}

export interface CreateArtefactInput {
  locationId: string;
  listTypeId: number;
  contentDate: string;
  type?: string;
  sensitivity?: string;
  language?: string;
  displayFrom?: string;
  displayTo?: string;
  isFlatFile?: boolean;
  provenance?: string;
}
