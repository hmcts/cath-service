import { parseDate } from "@hmcts/web-core";
import type { DatePart } from "../users/options-validation.js";

export const PUBLICATION_MIGRATION_SCOPES = ["ALL", "DATE_RANGE", "INDIVIDUAL"] as const;
// OTHER stands for every source system not listed, so a new OG CaTH provenance can still be selected
export const SOURCE_SYSTEMS = ["SNL", "COMMON_PLATFORM", "CP_CATH", "PDDA", "MANUAL_UPLOAD", "OTHER"] as const;
export const OTHER_SOURCE_SYSTEM = "OTHER";

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGITS = /^\d+$/;
const DATE_PARTS = ["day", "month", "year"] as const;
const DATE_FIELDS = ["dateFrom", "dateTo"] as const;

export function validatePublicationMigrationOptions(body: unknown, messages: PublicationOptionsMessages): PublicationOptionsValidationResult {
  const input = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const scope = readString(input.scope);

  if (!isScope(scope)) {
    return invalid([{ field: "scope", href: "#scope", text: messages.scopeRequired }]);
  }

  if (scope === "INDIVIDUAL") {
    const artefactId = readString(input.artefactId).trim();
    if (!artefactId) return invalid([{ field: "artefactId", href: "#artefactId", text: messages.artefactIdRequired }]);
    if (!UUID_PATTERN.test(artefactId)) return invalid([{ field: "artefactId", href: "#artefactId", text: messages.artefactIdFormat }]);
    return { kind: "valid", options: { scope, artefactId: artefactId.toLowerCase() } };
  }

  const filters = { sourceSystems: readSourceSystems(input.sourceSystems), includeExpired: readString(input.includeExpired) === "true" };
  if (scope === "ALL") {
    return { kind: "valid", options: { scope, ...filters } };
  }

  const dates = DATE_FIELDS.map((field) => ({ field, result: validateDate(input, field, messages[field]) }));
  const errors = dates.flatMap(({ field, result }) =>
    result.kind === "invalid" ? [{ field, href: `#${field}-${result.highlight[0]}`, text: result.text, highlight: result.highlight }] : []
  );
  if (errors.length > 0) return invalid(errors);

  const [dateFrom, dateTo] = dates.map(({ result }) => (result.kind === "valid" ? result.isoDate : ""));
  if (dateFrom > dateTo) {
    return invalid([{ field: "dateFrom", href: "#dateFrom-day", text: messages.fromAfterTo, highlight: [...DATE_PARTS] }]);
  }

  return { kind: "valid", options: { scope, dateFrom, dateTo, ...filters } };
}

// Options are stored as JSON on the run row; anything unreadable is treated as no selection rather than everything
export function parsePublicationMigrationOptions(value: unknown): PublicationMigrationOptions | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const options = value as Record<string, unknown>;
  if (options.scope === "INDIVIDUAL") {
    return typeof options.artefactId === "string" && UUID_PATTERN.test(options.artefactId)
      ? { scope: "INDIVIDUAL", artefactId: options.artefactId }
      : undefined;
  }

  const filters = {
    sourceSystems: Array.isArray(options.sourceSystems) ? readSourceSystems(options.sourceSystems) : [],
    includeExpired: options.includeExpired === true,
    ...readCourt(options)
  };
  if (options.scope === "ALL") return { scope: "ALL", ...filters };
  if (options.scope === "DATE_RANGE" && typeof options.dateFrom === "string" && typeof options.dateTo === "string") {
    return { scope: "DATE_RANGE", dateFrom: options.dateFrom, dateTo: options.dateTo, ...filters };
  }
  return undefined;
}

// A run started before courts could be chosen has none
function readCourt(options: Record<string, unknown>): Partial<PublicationCourt> {
  const { locationId, locationName, locationWelshName } = options;
  return Number.isInteger(locationId) && typeof locationName === "string" && typeof locationWelshName === "string"
    ? { locationId: locationId as number, locationName, locationWelshName }
    : {};
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isScope(value: string): value is PublicationMigrationScope {
  return (PUBLICATION_MIGRATION_SCOPES as readonly string[]).includes(value);
}

// A checkbox group posts a string for one ticked box and an array for several. Values not offered are ignored.
function readSourceSystems(value: unknown): SourceSystem[] {
  const values = (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === "string");
  const unknown = values.filter((item) => !(SOURCE_SYSTEMS as readonly string[]).includes(item));
  if (unknown.length > 0) console.warn(`Migrate publications ignored ${unknown.length} unknown source system value(s)`);
  return SOURCE_SYSTEMS.filter((system) => values.includes(system));
}

function invalid(errors: FieldError[]): PublicationOptionsValidationResult {
  return {
    kind: "invalid",
    errors: errors.map(({ text, href }) => ({ text, href })),
    fieldErrors: Object.fromEntries(errors.map(({ field, text, highlight }) => [field, { text, highlight: highlight ?? [] }]))
  };
}

// Future dates are allowed: display periods run into the future
function validateDate(input: Record<string, unknown>, field: DateField, messages: PublicationDateMessages): DateResult {
  const parts = Object.fromEntries(DATE_PARTS.map((part) => [part, readString(input[`${field}-${part}`]).trim()])) as Record<DatePart, string>;
  const missing = DATE_PARTS.filter((part) => parts[part] === "");

  if (missing.length === DATE_PARTS.length) return { kind: "invalid", text: messages.required, highlight: [...DATE_PARTS] };
  if (missing.length > 0) return { kind: "invalid", text: messages.missingParts(missing), highlight: missing };

  const isWellFormed = DATE_PARTS.every((part) => DIGITS.test(parts[part])) && parts.year.length === 4;
  const date = isWellFormed ? parseDate(parts) : null;
  if (!date) return { kind: "invalid", text: messages.invalid, highlight: [...DATE_PARTS] };

  return { kind: "valid", isoDate: date.toISOString().slice(0, 10) };
}

export type PublicationMigrationScope = (typeof PUBLICATION_MIGRATION_SCOPES)[number];
export type SourceSystem = (typeof SOURCE_SYSTEMS)[number];

// A type, not an interface, so the options can be described for the audit log as a plain record
type SelectionFilters = {
  sourceSystems: SourceSystem[];
  includeExpired: boolean;
} & Partial<PublicationCourt>;

// AI CaTH's location, whose ID OG CaTH publications carry; its names are kept so a run describes itself in either language
export type PublicationCourt = {
  locationId: number;
  locationName: string;
  locationWelshName: string;
};

export type PublicationMigrationOptions =
  | ({ scope: "ALL" } & SelectionFilters)
  | ({ scope: "DATE_RANGE"; dateFrom: string; dateTo: string } & SelectionFilters)
  | { scope: "INDIVIDUAL"; artefactId: string };

type DateField = (typeof DATE_FIELDS)[number];

export interface PublicationDateMessages {
  required: string;
  missingParts: (parts: DatePart[]) => string;
  invalid: string;
}

export interface PublicationOptionsMessages {
  scopeRequired: string;
  dateFrom: PublicationDateMessages;
  dateTo: PublicationDateMessages;
  fromAfterTo: string;
  artefactIdRequired: string;
  artefactIdFormat: string;
  courtNotSelected: string;
}

export type PublicationOptionsValidationResult =
  | { kind: "valid"; options: PublicationMigrationOptions }
  | { kind: "invalid"; errors: { text: string; href: string }[]; fieldErrors: Record<string, { text: string; highlight: string[] }> };

type DateResult = { kind: "valid"; isoDate: string } | { kind: "invalid"; text: string; highlight: DatePart[] };

interface FieldError {
  field: string;
  href: string;
  text: string;
  highlight?: string[];
}
