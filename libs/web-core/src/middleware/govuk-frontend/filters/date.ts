// See the note in time.ts: the date must be the London one, not the pod's UTC one.
const TIME_ZONE = "Europe/London";

export const dateFilter = (value: Date | string, format?: string) => {
  if (!value) return "";
  const date = new Date(value);
  if (format === "short") {
    return date.toLocaleDateString("en-GB", { timeZone: TIME_ZONE });
  }
  if (format === "compact") {
    const parts = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: TIME_ZONE
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find(({ type: partType }) => partType === type)?.value ?? "";
    return `${part("day")} ${part("month")} ${part("year")}`;
  }
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE
  });
};
