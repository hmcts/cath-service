// Order matters: it is the deletion order, because artefacts and subscriptions reference list types, locations and users
export const DATA_TYPES = [
  "artefacts",
  "subscriptions",
  "users",
  "userArchives",
  "locations",
  "listTypes",
  "subJurisdictions",
  "jurisdictions",
  "regions",
  "mediaApplications",
  "thirdPartyUsers"
] as const;

// Only these tables have a column the created date range can be applied to
export const DATE_FILTERABLE_DATA_TYPES: readonly DataType[] = [
  "artefacts",
  "subscriptions",
  "users",
  "userArchives",
  "listTypes",
  "mediaApplications",
  "thirdPartyUsers"
];

// Deleting these removes every artefact under them whatever its source system, so they cannot be combined with that filter
export const SOURCE_SYSTEM_CONFLICTING_DATA_TYPES: readonly DataType[] = ["locations", "listTypes"];

export const MIN_PREFIX_LENGTH = 5;
export const MAX_PREFIX_LENGTH = 100;

export function isDataType(value: unknown): value is DataType {
  return typeof value === "string" && (DATA_TYPES as readonly string[]).includes(value);
}

export function emptyCounts(): CleanupCounts {
  return Object.fromEntries(DATA_TYPES.map((type) => [type, 0])) as CleanupCounts;
}

export function totalCount(counts: CleanupCounts): number {
  return DATA_TYPES.reduce((total, type) => total + (counts[type] ?? 0), 0);
}

export function hasDateRange(criteria: CleanupCriteria): boolean {
  return criteria.createdFrom !== undefined || criteria.createdTo !== undefined;
}

export function isExcludedByDateFilter(type: DataType, criteria: CleanupCriteria): boolean {
  return hasDateRange(criteria) && !DATE_FILTERABLE_DATA_TYPES.includes(type);
}

export function isSelected(type: DataType, criteria: CleanupCriteria): boolean {
  return criteria.dataTypes.includes(type) && !isExcludedByDateFilter(type, criteria);
}

export type DataType = (typeof DATA_TYPES)[number];

export type CleanupCounts = Record<DataType, number>;

export interface CleanupCriteria {
  prefix: string;
  dataTypes: DataType[];
  // Calendar dates as YYYY-MM-DD; both ends are inclusive
  createdFrom?: string;
  createdTo?: string;
  // Raw artefact provenance values; empty means no source-system filter
  sourceSystems: string[];
}
