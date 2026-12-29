import { type DateMessages, validateDateRange } from "../run/date-range-validation.js";

export const REVERSE_USER_MIGRATION_SCOPES = ["ALL", "DATE_RANGE"] as const;

const DATE_FIELDS = ["changedFrom", "changedTo"] as const;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function validateReverseUserMigrationOptions(body: unknown, messages: ReverseOptionsMessages, today = new Date()): ReverseOptionsValidationResult {
  const input = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const scope = typeof input.scope === "string" ? input.scope : "";

  if (scope === "ALL") return { kind: "valid", options: { scope } };
  if (scope !== "DATE_RANGE") {
    return invalid([{ field: "scope", href: "#scope", text: messages.scopeRequired, highlight: [] }]);
  }

  const range = validateDateRange(input, DATE_FIELDS, messages, today);
  if (range.kind === "invalid") return invalid(range.errors);
  return { kind: "valid", options: { scope, changedFrom: range.from, changedTo: range.to } };
}

// Options are stored as JSON on the run row and matched exactly by the dry-run gate, so this rebuilds them with only
// their own keys; anything unreadable is no selection rather than all records
export function parseReverseUserMigrationOptions(value: unknown): ReverseUserMigrationOptions | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const options = value as Record<string, unknown>;
  if (options.scope === "ALL") return { scope: "ALL" };
  if (options.scope === "DATE_RANGE" && isIsoDate(options.changedFrom) && isIsoDate(options.changedTo)) {
    return { scope: "DATE_RANGE", changedFrom: options.changedFrom, changedTo: options.changedTo };
  }
  return undefined;
}

// Inclusive London dates as [from 00:00 Europe/London, to + 1 day 00:00 Europe/London) in UTC
export function toSelectionWindow(options: ReverseUserMigrationOptions): SelectionWindow | undefined {
  if (options.scope !== "DATE_RANGE") return undefined;
  const dayAfterTo = new Date(new Date(`${options.changedTo}T00:00:00Z`).getTime() + DAY_MS).toISOString().slice(0, 10);
  return { from: londonMidnight(options.changedFrom), before: londonMidnight(dayAfterTo) };
}

// London is UTC or UTC+1, and clocks change at 01:00 UTC, so the London hour at UTC midnight is that day's offset
function londonMidnight(isoDate: string): Date {
  const utcMidnight = new Date(`${isoDate}T00:00:00Z`);
  const londonHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(utcMidnight));
  return new Date(utcMidnight.getTime() - londonHour * HOUR_MS);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function invalid(errors: { field: string; href: string; text: string; highlight: string[] }[]): ReverseOptionsValidationResult {
  return {
    kind: "invalid",
    errors: errors.map(({ text, href }) => ({ text, href })),
    fieldErrors: Object.fromEntries(errors.map(({ field, text, highlight }) => [field, { text, highlight }]))
  };
}

export type ReverseUserMigrationOptions = { scope: "ALL" } | { scope: "DATE_RANGE"; changedFrom: string; changedTo: string };

export interface SelectionWindow {
  from: Date;
  before: Date;
}

export interface ReverseOptionsMessages {
  scopeRequired: string;
  changedFrom: DateMessages;
  changedTo: DateMessages;
  fromAfterTo: string;
}

export type ReverseOptionsValidationResult =
  | { kind: "valid"; options: ReverseUserMigrationOptions }
  | { kind: "invalid"; errors: { text: string; href: string }[]; fieldErrors: Record<string, { text: string; highlight: string[] }> };
