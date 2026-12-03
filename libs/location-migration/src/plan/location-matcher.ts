import { referenceKey } from "@hmcts/location";
import type { PlanIssue } from "./plan-issue.js";

// E2E courts (e2e-tests/utils), smoke test courts, and UI-baseline run courts (apps/ui-baseline/cath/run.ts)
const TEST_LOCATION_NAME = /^(E2E_|SMOKE_TEST_LOCATION_|uic[0-9a-z]{8,} )/;
// The location seeds that #1839 removed gave every seeded court one made-up reference, SNL::<locationId + 100>.
// Seeded environments still hold them, so they are not evidence that two locations are the same court.
const SEEDED_REFERENCE_PROVENANCE = "SNL";
const SEEDED_REFERENCE_OFFSET = 100;

export function isTestLocation(name: string): boolean {
  return TEST_LOCATION_NAME.test(name);
}

export function toNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

// AI CaTH's seed IDs are arbitrary, so an equal ID with nothing else in common is the weakest match and is tried last
export function matchLocations<O extends MatchableLocation, A extends MatchableLocation>(ogLocations: O[], aiLocations: A[]): MatchResult<O, A> {
  const pairs: MatchedPair<O, A>[] = [];
  const issues: PlanIssue[] = [];
  const matchedOg = new Set<O>();
  const matchedAi = new Set<A>();
  const ambiguous = new Set<O | A>();
  const aiById = new Map(aiLocations.map((location) => [location.locationId, location]));

  for (const og of ogLocations) {
    const ai = aiById.get(og.locationId);
    if (ai && corroborates(og, ai)) {
      pairs.push({ og, ai, pass: 1 });
      matchedOg.add(og);
      matchedAi.add(ai);
    }
  }

  const remainingOg = ogLocations.filter((og) => !matchedOg.has(og));
  const remainingAi = aiLocations.filter((ai) => !matchedAi.has(ai));
  const candidatesForOg = new Map(remainingOg.map((og) => [og, remainingAi.filter((ai) => corroborates(og, ai))]));
  const candidatesForAi = new Map(remainingAi.map((ai) => [ai, remainingOg.filter((og) => corroborates(og, ai))]));

  for (const [og, candidates] of candidatesForOg) {
    if (candidates.length > 1) {
      ambiguous.add(og);
      issues.push(...candidates.map((ai) => ({ code: "ambiguous-match" as const, ogLocationId: og.locationId, aiLocationId: ai.locationId })));
    }
  }
  for (const [ai, candidates] of candidatesForAi) {
    if (candidates.length > 1) {
      ambiguous.add(ai);
      issues.push(...candidates.map((og) => ({ code: "ambiguous-match" as const, ogLocationId: og.locationId, aiLocationId: ai.locationId })));
    }
  }

  for (const [og, candidates] of candidatesForOg) {
    const [ai] = candidates;
    if (candidates.length === 1 && !ambiguous.has(og) && !ambiguous.has(ai)) {
      pairs.push({ og, ai, pass: 2 });
      matchedOg.add(og);
      matchedAi.add(ai);
      if (!sharesName(og, ai)) {
        issues.push({ code: "matched-by-reference-only", ogLocationId: og.locationId, aiLocationId: ai.locationId });
      }
    }
  }

  for (const og of ogLocations) {
    const ai = aiById.get(og.locationId);
    if (ai && !matchedOg.has(og) && !matchedAi.has(ai) && !ambiguous.has(og) && !ambiguous.has(ai)) {
      pairs.push({ og, ai, pass: 3 });
      matchedOg.add(og);
      matchedAi.add(ai);
      issues.push({ code: "matched-by-id-only", ogLocationId: og.locationId, aiLocationId: ai.locationId });
    }
  }

  return {
    pairs,
    unmatchedOg: ogLocations.filter((og) => !matchedOg.has(og)),
    unmatchedAi: aiLocations.filter((ai) => !matchedAi.has(ai)),
    issues
  };
}

function corroborates(og: MatchableLocation, ai: MatchableLocation): boolean {
  return sharesName(og, ai) || sharesReference(og, ai);
}

function sharesName(og: MatchableLocation, ai: MatchableLocation): boolean {
  return toNameKey(og.name) === toNameKey(ai.name) || toNameKey(og.welshName) === toNameKey(ai.welshName);
}

function sharesReference(og: MatchableLocation, ai: MatchableLocation): boolean {
  const aiReferences = new Set(ai.references.filter((reference) => !isSeededReference(ai.locationId, reference)).map(referenceKey));
  return og.references.some((reference) => aiReferences.has(referenceKey(reference)));
}

function isSeededReference(locationId: number, { provenance, provenanceLocationId }: MatchableReference): boolean {
  return provenance === SEEDED_REFERENCE_PROVENANCE && provenanceLocationId === String(locationId + SEEDED_REFERENCE_OFFSET);
}

export interface MatchableLocation {
  locationId: number;
  name: string;
  welshName: string;
  references: MatchableReference[];
}

interface MatchableReference {
  provenance: string;
  provenanceLocationId: string;
}

export interface MatchedPair<O, A> {
  og: O;
  ai: A;
  pass: 1 | 2 | 3;
}

export interface MatchResult<O, A> {
  pairs: MatchedPair<O, A>[];
  unmatchedOg: O[];
  unmatchedAi: A[];
  issues: PlanIssue[];
}
