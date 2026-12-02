import {
  type CleanupCriteria,
  DATA_TYPES,
  type DataType,
  isDataType,
  MAX_PREFIX_LENGTH,
  MIN_PREFIX_LENGTH,
  SOURCE_SYSTEM_CONFLICTING_DATA_TYPES
} from "./model.js";

// Restricting the prefix keeps LIKE wildcards other than the escaped underscore out of the match
const PREFIX_PATTERN = /^[A-Za-z0-9_-]+$/;
const INVALID_DATE = Symbol("invalid-date");

export function validateCleanupCriteria(input: CleanupCriteriaInput, knownSourceSystems: string[]): CriteriaValidationResult {
  const errors: CriteriaError[] = [];

  const prefix = typeof input.prefix === "string" ? input.prefix.trim() : "";
  const prefixError = validatePrefix(prefix);
  if (prefixError) {
    errors.push({ field: "prefix", code: prefixError });
  }

  const submittedDataTypes = toStringArray(input.dataTypes);
  if (!submittedDataTypes.every(isDataType)) {
    errors.push({ field: "dataTypes", code: "data-type-invalid" });
  }
  const dataTypes: DataType[] = submittedDataTypes.length > 0 ? DATA_TYPES.filter((type) => submittedDataTypes.includes(type)) : [...DATA_TYPES];

  const createdFrom = parseDateParts(input.createdFrom);
  const createdTo = parseDateParts(input.createdTo);
  if (createdFrom === INVALID_DATE) {
    errors.push({ field: "createdFrom", code: "created-from-invalid" });
  }
  if (createdTo === INVALID_DATE) {
    errors.push({ field: "createdTo", code: "created-to-invalid" });
  }
  if (typeof createdFrom === "string" && typeof createdTo === "string" && createdFrom > createdTo) {
    errors.push({ field: "createdFrom", code: "created-from-after-to" });
  }

  const sourceSystems = toStringArray(input.sourceSystems);
  if (!sourceSystems.every((value) => knownSourceSystems.includes(value))) {
    errors.push({ field: "sourceSystems", code: "source-system-invalid" });
  } else if (sourceSystems.length > 0 && dataTypes.some((type) => SOURCE_SYSTEM_CONFLICTING_DATA_TYPES.includes(type))) {
    errors.push({ field: "sourceSystems", code: "source-system-with-parents" });
  }

  if (errors.length > 0) {
    return { isValid: false, errors };
  }

  return {
    isValid: true,
    criteria: {
      prefix,
      dataTypes,
      createdFrom: createdFrom as string | undefined,
      createdTo: createdTo as string | undefined,
      sourceSystems
    }
  };
}

function validatePrefix(prefix: string): CriteriaErrorCode | undefined {
  if (prefix.length === 0) return "prefix-required";
  if (prefix.length < MIN_PREFIX_LENGTH) return "prefix-too-short";
  if (prefix.length > MAX_PREFIX_LENGTH) return "prefix-too-long";
  if (!PREFIX_PATTERN.test(prefix)) return "prefix-invalid-characters";
  return undefined;
}

function toStringArray(value: unknown): string[] {
  if (value === undefined || value === null || value === "") return [];
  const values = Array.isArray(value) ? value : [value];
  return values.filter((item): item is string => typeof item === "string" && item !== "");
}

// Returns undefined when every part is blank, so the date range is optional
function parseDateParts(parts: DateParts | undefined): string | undefined | typeof INVALID_DATE {
  const day = trimPart(parts?.day);
  const month = trimPart(parts?.month);
  const year = trimPart(parts?.year);

  if (!day && !month && !year) return undefined;
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^\d{4}$/.test(year)) return INVALID_DATE;

  const dayNumber = Number(day);
  const monthNumber = Number(month);
  const yearNumber = Number(year);
  const date = new Date(Date.UTC(yearNumber, monthNumber - 1, dayNumber));
  const isRealDate = date.getUTCFullYear() === yearNumber && date.getUTCMonth() === monthNumber - 1 && date.getUTCDate() === dayNumber;

  return isRealDate ? date.toISOString().slice(0, 10) : INVALID_DATE;
}

function trimPart(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export type CriteriaField = "prefix" | "dataTypes" | "createdFrom" | "createdTo" | "sourceSystems";

export type CriteriaErrorCode =
  | "prefix-required"
  | "prefix-too-short"
  | "prefix-too-long"
  | "prefix-invalid-characters"
  | "data-type-invalid"
  | "created-from-invalid"
  | "created-to-invalid"
  | "created-from-after-to"
  | "source-system-invalid"
  | "source-system-with-parents";

export interface CriteriaError {
  field: CriteriaField;
  code: CriteriaErrorCode;
}

export interface DateParts {
  day?: unknown;
  month?: unknown;
  year?: unknown;
}

export interface CleanupCriteriaInput {
  prefix?: unknown;
  dataTypes?: unknown;
  createdFrom?: DateParts;
  createdTo?: DateParts;
  sourceSystems?: unknown;
}

export type CriteriaValidationResult = { isValid: true; criteria: CleanupCriteria } | { isValid: false; errors: CriteriaError[] };
