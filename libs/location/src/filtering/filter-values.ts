import { getAllJurisdictions, getAllRegions, getAllSubJurisdictions } from "../repository/queries.js";

const CLEAR_ALL = "all";

export async function resolveFilterValues(filterValuesQuery: unknown, clearQuery: unknown): Promise<ResolvedFilterValues> {
  const clear = typeof clearQuery === "string" ? normalise(clearQuery) : "";
  const names = clear === CLEAR_ALL ? [] : splitFilterValues(filterValuesQuery).filter((name) => normalise(name) !== clear);

  if (names.length === 0) {
    return { jurisdictions: [], subJurisdictions: [], regions: [] };
  }

  const wanted = new Set(names.map(normalise));
  const matches = (entry: { name: string; welshName: string }) => wanted.has(normalise(entry.name)) || wanted.has(normalise(entry.welshName));

  const [jurisdictions, subJurisdictions, regions] = await Promise.all([getAllJurisdictions(), getAllSubJurisdictions(), getAllRegions()]);

  return {
    jurisdictions: jurisdictions.filter(matches).map((j) => j.jurisdictionId),
    subJurisdictions: subJurisdictions.filter(matches).map((s) => s.subJurisdictionId),
    regions: regions.filter(matches).map((r) => r.regionId)
  };
}

function splitFilterValues(filterValuesQuery: unknown): string[] {
  const values = Array.isArray(filterValuesQuery) ? filterValuesQuery : [filterValuesQuery];
  return values
    .filter((value): value is string => typeof value === "string")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

function normalise(value: string): string {
  return value.trim().toLowerCase();
}

export interface ResolvedFilterValues {
  jurisdictions: number[];
  subJurisdictions: number[];
  regions: number[];
}
