import { parseDate } from "@hmcts/web-core";

const DIGITS = /^\d+$/;
const DATE_PARTS = ["day", "month", "year"] as const;

// Both dates are required and must be real dates, today or in the past (London), with From not after To. Each area
// names its own two fields (e.g. lastSignedInFrom/To, changedFrom/To) and messages.
export function validateDateRange<F extends string>(
  input: Record<string, unknown>,
  [fromField, toField]: readonly [F, F],
  messages: DateRangeMessages<F>,
  today = new Date()
): DateRangeResult<F> {
  const todayIso = toLondonIsoDate(today);
  const dates = [fromField, toField].map((field) => ({ field, result: validateDate(input, field, messages[field], todayIso) }));
  const errors = dates.flatMap(({ field, result }) =>
    result.kind === "invalid" ? [{ field, href: `#${field}-${result.highlight[0]}`, text: result.text, highlight: [...result.highlight] }] : []
  );
  if (errors.length > 0) return { kind: "invalid", errors };

  const [from, to] = dates.map(({ result }) => (result.kind === "valid" ? result.isoDate : ""));
  if (from > to) {
    return { kind: "invalid", errors: [{ field: fromField, href: `#${fromField}-day`, text: messages.fromAfterTo, highlight: [...DATE_PARTS] }] };
  }

  return { kind: "valid", from, to };
}

export function toLondonIsoDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function validateDate(input: Record<string, unknown>, field: string, messages: DateMessages, todayIso: string): DateResult {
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

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export type DatePart = (typeof DATE_PARTS)[number];

export interface DateMessages {
  required: string;
  missingParts: (parts: DatePart[]) => string;
  invalid: string;
  future: string;
}

export type DateRangeMessages<F extends string> = Record<F, DateMessages> & { fromAfterTo: string };

export type DateRangeResult<F extends string> =
  | { kind: "valid"; from: string; to: string }
  | { kind: "invalid"; errors: { field: F; href: string; text: string; highlight: string[] }[] };

type DateResult = { kind: "valid"; isoDate: string } | { kind: "invalid"; text: string; highlight: DatePart[] };
