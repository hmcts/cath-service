import type { TestSupportClient } from "./test-support-client.js";

// Region and sub-jurisdiction ids are assigned on insert and differ between environments, so filters are chosen by their
// stable names and resolved on the environment under test
export async function resolveReferenceFilters(api: TestSupportClient, names: FilterNames): Promise<ReferenceFilters> {
  const [jurisdictions, regions, subJurisdictions] = await Promise.all([
    api<Jurisdiction[]>("GET", "/jurisdictions"),
    api<Region[]>("GET", "/regions"),
    api<SubJurisdiction[]>("GET", "/sub-jurisdictions")
  ]);

  return {
    jurisdictionId: findByName(jurisdictions, names.jurisdiction, "jurisdiction").jurisdictionId,
    regionId: findByName(regions, names.region, "region").regionId,
    subJurisdictionIds: names.subJurisdictions.map((name) => findByName(subJurisdictions, name, "sub-jurisdiction").subJurisdictionId)
  };
}

export function parseNameList(value: string, option: string): string[] {
  const names = value
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  if (names.length === 0) {
    throw new Error(`${option} needs at least one name`);
  }

  return names;
}

// One record for the alphabetical-search feeder. The sub-jurisdictions are a ready-made query string because the page
// takes a repeated subJurisdiction parameter and a Gatling EL path cannot repeat one.
export function alphabeticalFilterRecord(filters: ReferenceFilters): AlphabeticalFilterRecord {
  return {
    jurisdictionId: filters.jurisdictionId,
    regionId: filters.regionId,
    subJurisdictionQuery: filters.subJurisdictionIds.map((id) => `subJurisdiction=${id}`).join("&")
  };
}

function findByName<T extends { name: string }>(rows: readonly T[], name: string, kind: string): T {
  const match = rows.find((row) => row.name === name);
  if (!match) {
    throw new Error(`No ${kind} named '${name}' on this environment. Known: ${rows.map((row) => row.name).join(", ")}`);
  }
  return match;
}

export interface FilterNames {
  jurisdiction: string;
  region: string;
  subJurisdictions: string[];
}

export interface ReferenceFilters {
  jurisdictionId: number;
  regionId: number;
  subJurisdictionIds: number[];
}

export interface AlphabeticalFilterRecord {
  jurisdictionId: number;
  regionId: number;
  subJurisdictionQuery: string;
}

interface Jurisdiction {
  jurisdictionId: number;
  name: string;
}

interface Region {
  regionId: number;
  name: string;
}

interface SubJurisdiction {
  subJurisdictionId: number;
  name: string;
}
