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
  const aiById = new Map(aiLocations.map((location) => [location.locationId, location]));
  const sameIdPairs = matchSameIdCorroborated(ogLocations, aiById);

  const sameIdOg = new Set(sameIdPairs.map((pair) => pair.og));
  const sameIdAi = new Set(sameIdPairs.map((pair) => pair.ai));
  const remainingOg = ogLocations.filter((og) => !sameIdOg.has(og));
  const remainingAi = aiLocations.filter((ai) => !sameIdAi.has(ai));
  const candidatesForOg = new Map(remainingOg.map((og) => [og, remainingAi.filter((ai) => corroborates(og, ai))]));
  const candidatesForAi = new Map(remainingAi.map((ai) => [ai, remainingOg.filter((og) => corroborates(og, ai))]));
  const ogSide = findAmbiguous(candidatesForOg, (og, ai) => pairIssue("ambiguous-match", og, ai));
  const aiSide = findAmbiguous(candidatesForAi, (ai, og) => pairIssue("ambiguous-match", og, ai));
  const ambiguous = new Set<O | A>([...ogSide.ambiguous, ...aiSide.ambiguous]);

  const corroboratedPairs = matchUniqueCandidates(candidatesForOg, ambiguous);
  const idOnlyPairs = matchSameIdOnly(ogLocations, aiById, [...sameIdPairs, ...corroboratedPairs], ambiguous);
  const pairs = [...sameIdPairs, ...corroboratedPairs, ...idOnlyPairs];
  const matchedOg = new Set(pairs.map((pair) => pair.og));
  const matchedAi = new Set(pairs.map((pair) => pair.ai));

  return {
    pairs,
    unmatchedOg: ogLocations.filter((og) => !matchedOg.has(og)),
    unmatchedAi: aiLocations.filter((ai) => !matchedAi.has(ai)),
    issues: [
      ...ogSide.issues,
      ...aiSide.issues,
      ...corroboratedPairs.filter(({ og, ai }) => !sharesName(og, ai)).map(({ og, ai }) => pairIssue("matched-by-reference-only", og, ai)),
      ...idOnlyPairs.map(({ og, ai }) => pairIssue("matched-by-id-only", og, ai))
    ]
  };
}

function matchSameIdCorroborated<O extends MatchableLocation, A extends MatchableLocation>(ogLocations: O[], aiById: Map<number, A>): MatchedPair<O, A>[] {
  return ogLocations.flatMap((og) => {
    const ai = aiById.get(og.locationId);
    return ai && corroborates(og, ai) ? [{ og, ai, pass: 1 as const }] : [];
  });
}

function findAmbiguous<K, C>(candidatesFor: Map<K, C[]>, toIssue: (location: K, candidate: C) => PlanIssue): { ambiguous: K[]; issues: PlanIssue[] } {
  const ambiguousEntries = [...candidatesFor].filter(([, candidates]) => candidates.length > 1);
  return {
    ambiguous: ambiguousEntries.map(([location]) => location),
    issues: ambiguousEntries.flatMap(([location, candidates]) => candidates.map((candidate) => toIssue(location, candidate)))
  };
}

function pairIssue(code: "ambiguous-match" | "matched-by-reference-only" | "matched-by-id-only", og: MatchableLocation, ai: MatchableLocation): PlanIssue {
  return { code, ogLocationId: og.locationId, aiLocationId: ai.locationId };
}

function matchUniqueCandidates<O extends MatchableLocation, A extends MatchableLocation>(
  candidatesForOg: Map<O, A[]>,
  ambiguous: Set<O | A>
): MatchedPair<O, A>[] {
  return [...candidatesForOg].flatMap(([og, candidates]) => {
    const [ai] = candidates;
    return candidates.length === 1 && !ambiguous.has(og) && !ambiguous.has(ai) ? [{ og, ai, pass: 2 as const }] : [];
  });
}

function matchSameIdOnly<O extends MatchableLocation, A extends MatchableLocation>(
  ogLocations: O[],
  aiById: Map<number, A>,
  earlierPairs: MatchedPair<O, A>[],
  ambiguous: Set<O | A>
): MatchedPair<O, A>[] {
  const matchedOg = new Set(earlierPairs.map((pair) => pair.og));
  const matchedAi = new Set(earlierPairs.map((pair) => pair.ai));
  const pairs: MatchedPair<O, A>[] = [];
  for (const og of ogLocations) {
    const ai = aiById.get(og.locationId);
    if (ai && !matchedOg.has(og) && !matchedAi.has(ai) && !ambiguous.has(og) && !ambiguous.has(ai)) {
      pairs.push({ og, ai, pass: 3 });
      matchedOg.add(og);
      matchedAi.add(ai);
    }
  }
  return pairs;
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
