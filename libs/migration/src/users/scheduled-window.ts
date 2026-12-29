import { toLondonIsoDate } from "../run/date-range-validation.js";
import type { UserMigrationOptions } from "./options-validation.js";

// OG CaTH's dates are whole, inclusive days, so reaching back a day absorbs clock skew between CaTH and PIP and
// sign-ins that span midnight. Records already migrated are skipped, never duplicated.
const WATERMARK_OVERLAP_DAYS = 1;

// OG CaTH has no created-since filter. A never-signed-in user is matched on their created date, and adding a
// subscription needs a sign-in, so the sign-in window catches new users and new subscriptions (clarification 1).
// If SDS say that does not hold, return { scope: "ALL", watermark } here instead.
export function buildScheduledOptions(watermark: Date, now: Date): ScheduledUserMigrationOptions {
  return {
    scope: "DATE_RANGE",
    lastSignedInFrom: subtractCalendarDays(toLondonIsoDate(watermark), WATERMARK_OVERLAP_DAYS),
    lastSignedInTo: toLondonIsoDate(now),
    watermark: watermark.toISOString()
  };
}

// Steps back whole calendar days, not 24-hour blocks: on the day the clocks go back a London day lasts 25 hours,
// so subtracting 24 hours from a late-evening watermark can land on the same London date and lose the overlap
function subtractCalendarDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

// The watermark is stored on the run so the window it was built from can be traced
export type ScheduledUserMigrationOptions = UserMigrationOptions & { watermark: string };
