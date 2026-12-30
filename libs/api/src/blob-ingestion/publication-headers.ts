import type { IncomingHttpHeaders } from "node:http";
import { ArtefactType, Language, Sensitivity } from "@hmcts/publication";
import type { ValidationError } from "./repository/model.js";

const HEADER = {
  provenance: "x-provenance",
  courtId: "x-court-id",
  locationId: "x-location-id",
  contentDate: "x-content-date",
  listType: "x-list-type",
  language: "x-language",
  type: "x-type",
  sensitivity: "x-sensitivity",
  displayFrom: "x-display-from",
  displayTo: "x-display-to",
  sourceArtefactId: "x-source-artefact-id"
} as const;

// The wire values match old CaTH's Language enum, which spells bilingual BI_LINGUAL. CaTH stores it as BILINGUAL.
const INBOUND_LANGUAGE = new Map<string, Language>([
  ["ENGLISH", Language.ENGLISH],
  ["WELSH", Language.WELSH],
  ["BI_LINGUAL", Language.BILINGUAL]
]);

/**
 * Converts the inbound `x-*` headers into validated publication metadata. This is the only
 * module that knows the wire header names — nothing downstream reads the request.
 *
 * Reports at most ONE error. The incumbent throws on the first failure
 * (ValidationService#validateRequiredHeader, and Spring's own MissingRequestHeaderException for
 * an absent header), so its `Message` body always carries a single sentence rather than a joined
 * list. Note the precedence when several headers are wrong is not guaranteed to match exactly —
 * there it falls out of Spring's argument-resolution order.
 *
 * Database-backed checks (list type existence, location resolution) deliberately stay in
 * validation.ts so the LCSU path can reuse them without duplicating queries.
 */
export function parsePublicationHeaders(headers: IncomingHttpHeaders): ParsedPublicationHeaders {
  const errors: ValidationError[] = [];

  const provenance = readHeader(headers, HEADER.provenance);
  // The spec declares x-court-id but its supersede prose says x-location-id; accept either,
  // with x-court-id winning when both are sent.
  const courtId = readHeader(headers, HEADER.courtId) ?? readHeader(headers, HEADER.locationId);
  const contentDate = readHeader(headers, HEADER.contentDate);
  const listType = readHeader(headers, HEADER.listType);
  const rawLanguage = readHeader(headers, HEADER.language);
  const language = rawLanguage ? INBOUND_LANGUAGE.get(rawLanguage) : undefined;
  const rawType = readHeader(headers, HEADER.type);
  const sensitivity = readHeader(headers, HEADER.sensitivity);
  const displayFrom = readHeader(headers, HEADER.displayFrom);
  const displayTo = readHeader(headers, HEADER.displayTo);
  const sourceArtefactId = readHeader(headers, HEADER.sourceArtefactId);

  requirePresent(errors, HEADER.provenance, provenance);
  requirePresent(errors, HEADER.courtId, courtId);
  requirePresent(errors, HEADER.contentDate, contentDate);
  requirePresent(errors, HEADER.language, rawLanguage);
  requirePresent(errors, HEADER.type, rawType);

  // The spec marks x-list-type required but notes "Only set when x-type is set to 'LIST'", and
  // the incumbent's own functional test uploads LCSU without it. Requiring it for LCSU would
  // reject every real PDDA HTML upload.
  if (rawType !== ArtefactType.LCSU) {
    requirePresent(errors, HEADER.listType, listType);
  }

  if (contentDate && !isValidISODate(contentDate)) {
    errors.push({ field: HEADER.contentDate, message: unparseable(HEADER.contentDate) });
  }

  if (rawLanguage && !language) {
    errors.push({ field: HEADER.language, message: unparseable(HEADER.language) });
  }

  if (sensitivity && !isEnumValue(Sensitivity, sensitivity)) {
    errors.push({ field: HEADER.sensitivity, message: unparseable(HEADER.sensitivity) });
  }

  // Case-sensitive, matching the incumbent's Java enum resolution. An unknown value is
  // rejected rather than silently defaulting to LIST.
  if (rawType && !isEnumValue(ArtefactType, rawType)) {
    errors.push({ field: HEADER.type, message: unparseable(HEADER.type) });
  }

  if (displayFrom && !isValidISODateTime(displayFrom)) {
    errors.push({ field: HEADER.displayFrom, message: unparseable(HEADER.displayFrom) });
  }

  if (displayTo && !isValidISODateTime(displayTo)) {
    errors.push({ field: HEADER.displayTo, message: unparseable(HEADER.displayTo) });
  }

  if (errors.length > 0) {
    return { errors: errors.slice(0, 1) };
  }

  return {
    errors,
    metadata: {
      provenance: provenance as string,
      courtId: courtId as string,
      contentDate: contentDate as string,
      listType: listType ?? null,
      language: language as string,
      type: rawType as ArtefactType,
      sensitivity: sensitivity ?? Sensitivity.PUBLIC,
      displayFrom: displayFrom ?? defaultDisplayFrom(rawType as ArtefactType),
      displayTo: displayTo ?? null,
      sourceArtefactId: sourceArtefactId ?? null
    }
  };
}

// As the incumbent (ValidationService#handleDateValidation): a general publication needs no display dates, and one
// sent without a display from date is displayed from when it is received
function defaultDisplayFrom(type: ArtefactType): string | null {
  return type === ArtefactType.GENERAL_PUBLICATION ? new Date().toISOString() : null;
}

function readHeader(headers: IncomingHttpHeaders, name: string): string | undefined {
  const raw = headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Verbatim from the incumbent's MethodArgumentTypeMismatchException handler. There every one of
 * these headers is bound to a Java enum or a LocalDateTime, so any value Spring cannot convert
 * produces this one sentence — it never names the permitted values. The same phrasing therefore
 * covers x-type, x-language, x-sensitivity and the three date headers.
 */
function unparseable(field: string): string {
  return `Unable to parse ${field}. Please check that the value is of the correct format for the field (See Swagger documentation for correct formats)`;
}

// Matches the incumbent verbatim: both EmptyRequestHeaderException and the
// MissingRequestHeaderException handler format the message this way, so an absent header and an
// empty one are indistinguishable to a publisher.
function requirePresent(errors: ValidationError[], field: string, value: string | undefined) {
  if (!value) {
    errors.push({ field, message: `${field} is mandatory however an empty value is provided` });
  }
}

function isEnumValue(enumObject: Record<string, string>, value: string): boolean {
  return Object.values(enumObject).includes(value);
}

function isValidISODate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(new Date(value).getTime());
}

function isValidISODateTime(value: string): boolean {
  return value.includes("T") && !Number.isNaN(new Date(value).getTime());
}

export interface PublicationMetadata {
  provenance: string;
  courtId: string;
  contentDate: string;
  listType: string | null;
  language: string;
  type: ArtefactType;
  sensitivity: string;
  displayFrom: string | null;
  displayTo: string | null;
  sourceArtefactId: string | null;
}

export interface ParsedPublicationHeaders {
  metadata?: PublicationMetadata;
  errors: ValidationError[];
}
