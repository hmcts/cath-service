// The SJP lists are published on a London timetable: the PDFs format in
// Europe/London, and the pods run in UTC, so a filter without a timeZone shows
// the wrong time and, at midnight, the wrong day during British Summer Time.
export const TIME_ZONE = "Europe/London";

export const timeFilter = (value: Date | string) => {
  if (!value) return "";
  const date = new Date(value);
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE
  });
};

export const time12Filter = (value: Date | string) => {
  if (!value) return "";
  const date = new Date(value);
  const minuteOfHour = new Intl.DateTimeFormat("en-GB", {
    minute: "numeric",
    timeZone: TIME_ZONE
  }).format(date);
  const options: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    hour12: true,
    ...(minuteOfHour !== "0" && { minute: "2-digit" }),
    timeZone: TIME_ZONE
  };
  return date.toLocaleTimeString("en-GB", options).replace(/\s/g, "").toLowerCase();
};
