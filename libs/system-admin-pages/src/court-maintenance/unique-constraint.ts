import type { CourtFieldError } from "./validation.js";

const UNIQUE_CONSTRAINT_CODE = "P2002";
const FOREIGN_KEY_CONSTRAINT_CODE = "P2003";
const RECORD_NOT_FOUND_CODE = "P2025";

const LOCATION_UNIQUE_CLASHES: UniqueClash[] = [
  { columns: ["location_id"], constraint: "location_pkey", error: { field: "locationId", key: "locationIdInUse" } },
  { columns: ["name"], constraint: "location_name_key", error: { field: "name", key: "nameInUse" } },
  { columns: ["welsh_name"], constraint: "location_welsh_name_key", error: { field: "welshName", key: "welshNameInUse" } }
];

const REFERENCE_UNIQUE_CLASH: UniqueClash = {
  columns: ["provenance", "provenance_location_id"],
  constraint: "location_reference_provenance_provenance_location_id_key",
  error: { field: "provenanceLocationId", key: "referenceInUse" }
};

// The pg driver adapter reports the clashing columns under driverAdapterError; the native engine reports target
export function mapUniqueConstraintError(error: unknown): CourtFieldError | null {
  if (getErrorCode(error) !== UNIQUE_CONSTRAINT_CODE) {
    return null;
  }

  const meta = (error as PrismaKnownError).meta;
  const rawTarget = meta?.driverAdapterError?.cause?.constraint?.fields ?? meta?.target ?? [];
  const target = (Array.isArray(rawTarget) ? rawTarget : [rawTarget]).map((item) => String(item));
  const candidates = meta?.modelName === "LocationReference" ? [REFERENCE_UNIQUE_CLASH] : [...LOCATION_UNIQUE_CLASHES, REFERENCE_UNIQUE_CLASH];
  const clash = candidates.find((candidate) => matchesClash(candidate, target));

  return clash ? { ...clash.error } : { field: "save", key: "saveFailed" };
}

export function mapForeignKeyConstraintError(error: unknown): CourtFieldError | null {
  if (getErrorCode(error) !== FOREIGN_KEY_CONSTRAINT_CODE) {
    return null;
  }

  const detail = JSON.stringify((error as PrismaKnownError).meta ?? {});
  if (detail.includes("sub_jurisdiction")) {
    return { field: "subJurisdictionIds", key: "subJurisdictionUnknown" };
  }
  if (detail.includes("region")) {
    return { field: "regionIds", key: "regionUnknown" };
  }
  return { field: "save", key: "saveFailed" };
}

export function isRecordNotFoundError(error: unknown): boolean {
  return getErrorCode(error) === RECORD_NOT_FOUND_CODE;
}

function getErrorCode(error: unknown): unknown {
  return typeof error === "object" && error !== null ? (error as PrismaKnownError).code : undefined;
}

function matchesClash(clash: UniqueClash, target: string[]): boolean {
  if (target.length === 1 && target[0] === clash.constraint) {
    return true;
  }
  return target.length === clash.columns.length && clash.columns.every((column) => target.includes(column));
}

interface UniqueClash {
  columns: string[];
  constraint: string;
  error: CourtFieldError;
}

interface PrismaKnownError {
  code?: unknown;
  meta?: {
    modelName?: string;
    target?: string | string[];
    driverAdapterError?: { cause?: { constraint?: { fields?: string[] } } };
  };
}
