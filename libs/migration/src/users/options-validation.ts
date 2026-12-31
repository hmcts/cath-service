import { validateEmail } from "@hmcts/system-admin-pages";
import { type DateMessages, validateDateRange } from "../run/date-range-validation.js";
import type { UserSourceFilter } from "./source.js";

export type { DateMessages, DatePart } from "../run/date-range-validation.js";

export const USER_MIGRATION_SCOPES = ["ALL", "DATE_RANGE", "INDIVIDUAL"] as const;

const MAX_QUERY_LENGTH = 254;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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

  const range = validateDateRange(input, DATE_FIELDS, messages, today);
  if (range.kind === "invalid") return invalid(range.errors);

  return { kind: "valid", options: { scope, lastSignedInFrom: range.from, lastSignedInTo: range.to } };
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

export type UserMigrationScope = (typeof USER_MIGRATION_SCOPES)[number];

export type UserMigrationOptions =
  | { scope: "ALL" }
  | { scope: "DATE_RANGE"; lastSignedInFrom: string; lastSignedInTo: string }
  | { scope: "INDIVIDUAL"; query: string };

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

interface FieldError {
  field: string;
  href: string;
  text: string;
  highlight?: string[];
}
