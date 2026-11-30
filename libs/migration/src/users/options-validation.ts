import { validateEmail } from "@hmcts/system-admin-pages";
import { parseDate } from "@hmcts/web-core";
import type { UserSourceFilter } from "./source.js";

export const USER_MIGRATION_SCOPES = ["ALL", "DATE_RANGE", "INDIVIDUAL"] as const;

const MAX_QUERY_LENGTH = 254;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGITS = /^\d+$/;
const DATE_PARTS = ["day", "month", "year"] as const;
const DATE_FIELDS = ["lastSignedInFrom", "lastSignedInTo"] as const;

export function validateUserMigrationOptions(body: unknown, messages: OptionsValidationMessages, today = new Date()): OptionsValidationResult {
  const input = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const scope = readString(input.scope);

  if (!isScope(scope)) {
    return invalid([{ field: "scope", href: "#scope", text: messages.scopeRequired }]);
  }

  if (scope === "ALL") {
    return { kind: "valid", options: { scope } };
  }

  if (scope === "INDIVIDUAL") {
    const query = readString(input.individualQuery).trim();
    const error = validateQuery(query, messages);
    return error ? invalid([{ field: "individualQuery", href: "#individualQuery", text: error }]) : { kind: "valid", options: { scope, query } };
  }

  const todayIso = toLondonIsoDate(today);
  const dates = DATE_FIELDS.map((field) => ({ field, result: validateDate(input, field, messages[field], todayIso) }));
  const errors = dates.flatMap(({ field, result }) =>
    result.kind === "invalid" ? [{ field, href: `#${field}-${result.highlight[0]}`, text: result.text, highlight: result.highlight }] : []
  );
  if (errors.length > 0) return invalid(errors);

  const [from, to] = dates.map(({ result }) => (result.kind === "valid" ? result.isoDate : ""));
  if (from > to) {
    return invalid([{ field: "lastSignedInFrom", href: "#lastSignedInFrom-day", text: messages.fromAfterTo, highlight: [...DATE_PARTS] }]);
  }

  return { kind: "valid", options: { scope, lastSignedInFrom: from, lastSignedInTo: to } };
}

export function toSourceFilter(options: UserMigrationOptions): UserSourceFilter {
  return options.scope === "DATE_RANGE" ? { lastSignedInFrom: options.lastSignedInFrom, lastSignedInTo: options.lastSignedInTo } : {};
}

// Options are stored as JSON on the run row; anything unreadable is treated as no selection rather than all users
export function parseUserMigrationOptions(value: unknown): UserMigrationOptions | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const options = value as Record<string, unknown>;
  if (options.scope === "ALL") return { scope: "ALL" };
  if (options.scope === "INDIVIDUAL" && typeof options.query === "string" && options.query) return { scope: "INDIVIDUAL", query: options.query };
  if (options.scope === "DATE_RANGE" && typeof options.lastSignedInFrom === "string" && typeof options.lastSignedInTo === "string") {
    return { scope: "DATE_RANGE", lastSignedInFrom: options.lastSignedInFrom, lastSignedInTo: options.lastSignedInTo };
  }
  return undefined;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isScope(value: string): value is UserMigrationScope {
  return (USER_MIGRATION_SCOPES as readonly string[]).includes(value);
}

function invalid(errors: FieldError[]): OptionsValidationResult {
  return {
    kind: "invalid",
    errors: errors.map(({ text, href }) => ({ text, href })),
    fieldErrors: Object.fromEntries(errors.map(({ field, text, highlight }) => [field, { text, highlight: highlight ?? [] }]))
  };
}

function validateQuery(query: string, messages: OptionsValidationMessages): string | undefined {
  if (!query) return messages.individualRequired;
  if (query.length > MAX_QUERY_LENGTH) return messages.individualTooLong;
  if (query.includes("@")) return validateEmail(query) ? undefined : messages.emailFormat;
  return UUID.test(query) ? undefined : messages.userIdFormat;
}

function validateDate(input: Record<string, unknown>, field: DateField, messages: DateMessages, todayIso: string): DateResult {
  const parts = Object.fromEntries(DATE_PARTS.map((part) => [part, readString(input[`${field}-${part}`]).trim()])) as Record<DatePart, string>;
  const missing = DATE_PARTS.filter((part) => parts[part] === "");

  if (missing.length === DATE_PARTS.length) return { kind: "invalid", text: messages.required, highlight: [...DATE_PARTS] };
  if (missing.length > 0) return { kind: "invalid", text: messages.missingParts(missing), highlight: missing };

  const isWellFormed = DATE_PARTS.every((part) => DIGITS.test(parts[part])) && parts.year.length === 4;
  const date = isWellFormed ? parseDate(parts) : null;
  if (!date) return { kind: "invalid", text: messages.invalid, highlight: [...DATE_PARTS] };

  const isoDate = date.toISOString().slice(0, 10);
  if (isoDate > todayIso) return { kind: "invalid", text: messages.future, highlight: [...DATE_PARTS] };

  return { kind: "valid", isoDate };
}

function toLondonIsoDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export type UserMigrationScope = (typeof USER_MIGRATION_SCOPES)[number];

export type UserMigrationOptions =
  | { scope: "ALL" }
  | { scope: "DATE_RANGE"; lastSignedInFrom: string; lastSignedInTo: string }
  | { scope: "INDIVIDUAL"; query: string };

export type DatePart = (typeof DATE_PARTS)[number];
type DateField = (typeof DATE_FIELDS)[number];

export interface DateMessages {
  required: string;
  missingParts: (parts: DatePart[]) => string;
  invalid: string;
  future: string;
}

export interface OptionsValidationMessages {
  scopeRequired: string;
  lastSignedInFrom: DateMessages;
  lastSignedInTo: DateMessages;
  fromAfterTo: string;
  individualRequired: string;
  individualTooLong: string;
  emailFormat: string;
  userIdFormat: string;
}

export type OptionsValidationResult =
  | { kind: "valid"; options: UserMigrationOptions }
  | { kind: "invalid"; errors: { text: string; href: string }[]; fieldErrors: Record<string, { text: string; highlight: string[] }> };

type DateResult = { kind: "valid"; isoDate: string } | { kind: "invalid"; text: string; highlight: DatePart[] };

interface FieldError {
  field: string;
  href: string;
  text: string;
  highlight?: string[];
}
