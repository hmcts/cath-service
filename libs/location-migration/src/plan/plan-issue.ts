const ISSUE_DESCRIPTIONS = {
  "og-empty": "OG CaTH returned no locations, so nothing can be compared",
  "og-rows-disagree": "OG CaTH returned this location more than once with different details",
  "unmapped-region": "An OG CaTH region has no matching AI CaTH region. Add the region, then do a new dry run",
  "unmapped-sub-jurisdiction": "An OG CaTH jurisdiction type has no matching AI CaTH sub-jurisdiction. Add the sub-jurisdiction, then do a new dry run",
  "unknown-provenance-type": "A provenance reference has a location type that is not recognised",
  "unknown-location-type": "The location type is not one of VENUE, REGION, OWNING_HEARING_LOCATION or NATIONAL",
  "duplicate-reference": "Two OG CaTH locations share a provenance reference. Add an owner for it to REFERENCE_OWNER",
  "duplicate-name": "Two OG CaTH locations have the same name",
  "duplicate-welsh-name": "Two OG CaTH locations have the same Welsh name",
  "ambiguous-match": "This location matches more than one location in the other service, so it was not matched",
  "name-in-use": "The OG CaTH name is held by an AI CaTH location that is being kept",
  "target-id-in-use": "The OG CaTH location ID is held by an AI CaTH location that is being kept",
  "reference-in-use": "An OG CaTH provenance reference is held by an AI CaTH location that is being kept",
  "negative-ai-id": "An AI CaTH location has a negative location ID",
  "orphans-at-target-id":
    "Publications, archived publications or subscriptions refer to this location ID, but no AI CaTH location has it. OG CaTH uses this ID for a location, so they would belong to that location. Correct or remove those records, then do a new dry run",
  "jurisdiction-mismatch": "The OG CaTH jurisdiction differs from the AI CaTH jurisdiction of its sub-jurisdictions; the sub-jurisdictions are used",
  "no-region": "The OG CaTH location has no region",
  "no-sub-jurisdiction": "The OG CaTH location has no jurisdiction type",
  "no-reference": "The OG CaTH location has no valid provenance reference",
  "reference-dropped": "A provenance reference was dropped: its provenance is not valid, its ID is blank, or another location owns it",
  "welsh-name-blank": "The OG CaTH Welsh name is blank, so the English name is used",
  "location-type-rows-disagree": "OG CaTH's provenance references for this location have different location types; the first is used",
  "employment-tribunal-added": "The Employment Tribunal sub-jurisdiction was added to this employment tribunal",
  "matched-by-id-only": "Matched by ID only; names differ",
  "matched-by-reference-only": "Matched by provenance reference only; names differ",
  "orphan-artefacts": "Publications refer to a location ID that no AI CaTH location has, and OG CaTH does not use. They are not changed",
  "orphan-archived-artefacts": "Archived publications refer to a location ID that no AI CaTH location has, and OG CaTH does not use. They are not changed",
  "orphan-subscriptions": "Subscriptions refer to a location ID that no AI CaTH location has, and OG CaTH does not use. They are not changed"
} as const;

const BLOCKING_CODES: ReadonlySet<IssueCode> = new Set<IssueCode>([
  "og-empty",
  "og-rows-disagree",
  "unmapped-region",
  "unmapped-sub-jurisdiction",
  "unknown-provenance-type",
  "unknown-location-type",
  "duplicate-reference",
  "duplicate-name",
  "duplicate-welsh-name",
  "ambiguous-match",
  "name-in-use",
  "target-id-in-use",
  "reference-in-use",
  "negative-ai-id",
  "orphans-at-target-id"
]);

export function isBlockingIssue(issue: PlanIssue): boolean {
  return BLOCKING_CODES.has(issue.code);
}

export function describeIssue(code: IssueCode): string {
  return ISSUE_DESCRIPTIONS[code];
}

export type IssueCode = keyof typeof ISSUE_DESCRIPTIONS;

export interface PlanIssue {
  code: IssueCode;
  ogLocationId?: number;
  aiLocationId?: number;
  count?: number;
}
