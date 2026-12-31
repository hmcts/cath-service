import { DateTime } from "luxon";

const DAY_MONTH_YEAR_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/**
 * Formats a Date object to a localized long date string (e.g., "15 January 2026")
 */
export function formatDisplayDate(date: Date, locale: string): string {
  const localeCode = locale === "cy" ? "cy-GB" : "en-GB";
  return date.toLocaleDateString(localeCode, {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

/**
 * Formats an ISO datetime string to separate date and time strings
 * Date format: "15 January 2026"
 * Time format: "2:30pm" or "2pm"
 */
export function formatLastUpdatedDateTime(isoDateTime: string, locale: string): { date: string; time: string } {
  const dt = DateTime.fromISO(isoDateTime).setZone("Europe/London").setLocale(locale);

  const date = dt.toFormat("d MMMM yyyy");
  const time = formatTo12Hour(dt.hour, dt.minute);

  return { date, time };
}

/**
 * Formats an "HH:MM" time string to a compact 12-hour format
 * Examples: "09:00" -> "9am", "10:05" -> "10:05am", "14:30" -> "2:30pm"
 */
export function formatHHMMTime(time: string): string {
  const [hoursStr, minutesStr] = time.split(":");
  const hours = Number.parseInt(hoursStr, 10);
  const minutes = Number.parseInt(minutesStr ?? "0", 10);

  if (Number.isNaN(hours)) return time;

  return formatTo12Hour(hours, minutes);
}

/**
 * Removes whitespace before a trailing am/pm and lowercases it: "9:30 PM" -> "9:30pm".
 * With dropZeroMinutes, on-the-hour times also lose their minutes: "9:00 am" -> "9am".
 * A suffix with no whitespace before it is left as-is ("9:30AM"), except when zero minutes are dropped.
 * trimEnd strips the same characters as the regex \s, including the U+202F some ICU versions emit.
 */
export function compactMeridiem(raw: string, { dropZeroMinutes = false } = {}): string {
  const suffix = raw.slice(-2).toLowerCase();
  if (suffix !== "am" && suffix !== "pm") return raw;

  const body = raw.slice(0, -2);
  const trimmed = body.trimEnd();
  if (dropZeroMinutes && trimmed.endsWith(":00")) return compactMeridiem(trimmed.slice(0, -3) + suffix);
  if (trimmed === body) return raw;

  return trimmed + suffix;
}

/**
 * Normalizes time format by replacing "." with ":"
 * Example: "2.30pm" -> "2:30pm"
 */
export function normalizeTime(time: string): string {
  return time.replace(".", ":");
}

/**
 * Formats a d/M/yyyy date string to a localized long date string
 * Example: "15/01/2026" -> "15 January 2026"
 * Input that is not a whole, valid d/M/yyyy date is returned unchanged so a bad value never breaks a download.
 */
export function formatDdMmYyyyDate(ddMMyyyyDate: string, locale: string): string {
  const match = DAY_MONTH_YEAR_PATTERN.exec(ddMMyyyyDate.trim());
  if (!match) return ddMMyyyyDate;

  const [, day, month, year] = match;
  const date = DateTime.fromObject({ year: Number(year), month: Number(month), day: Number(day) }, { zone: "utc" });
  if (!date.isValid) return ddMMyyyyDate;

  return date.setLocale(locale === "cy" ? "cy" : "en-GB").toFormat("d MMMM yyyy");
}

function formatTo12Hour(hours: number, minutes: number): string {
  const period = hours >= 12 ? "pm" : "am";
  const hour12 = hours % 12 || 12;
  const minuteStr = minutes > 0 ? `:${minutes.toString().padStart(2, "0")}` : "";
  return `${hour12}${minuteStr}${period}`;
}
