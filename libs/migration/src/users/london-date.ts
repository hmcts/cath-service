// OG CaTH filters on whole UK days, so dates sent to it are the Europe/London calendar date, not the UTC one
export function toLondonIsoDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
