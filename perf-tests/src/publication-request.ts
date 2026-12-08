// No Gatling imports, so the header and slot logic is unit tested under Node.

const DAY_MS = 24 * 60 * 60 * 1000;

export const PUBLICATION_PATH = "/v1/publication";

export function requestName(shapeName: string): string {
  return `POST ${PUBLICATION_PATH} ${shapeName}`;
}

// Each request in a run gets its own (court, content date) pair, so every request creates an artefact rather than
// superseding one still being written. The court cycles fastest, then the content date moves on a day. A run's courts are
// seeded for it alone (scripts/prepare.ts), so separate runs never share a pair either.
export function publicationSlot(sequence: number, locationIds: readonly string[], runStartedAtMs: number): PublicationSlot {
  if (locationIds.length === 0) {
    throw new Error("No perf locations: run `yarn workspace perf-tests prepare-run` first");
  }

  const courtId = locationIds[sequence % locationIds.length];
  const dayOffset = Math.floor(sequence / locationIds.length);
  const contentDateMs = Math.floor(runStartedAtMs / DAY_MS) * DAY_MS + dayOffset * DAY_MS;

  return {
    courtId,
    contentDate: toIsoString(contentDateMs),
    displayFrom: toIsoString(runStartedAtMs),
    displayTo: toIsoString(contentDateMs + DAY_MS)
  };
}

export function publicationHeaders(shape: { listType: string; provenance: string }, slot: PublicationSlot, sourceArtefactId: string): Record<string, string> {
  return {
    "x-provenance": shape.provenance,
    "x-court-id": slot.courtId,
    "x-list-type": shape.listType,
    "x-type": "LIST",
    "x-language": "ENGLISH",
    "x-sensitivity": "PUBLIC",
    "x-content-date": slot.contentDate,
    "x-display-from": slot.displayFrom,
    "x-display-to": slot.displayTo,
    "x-source-artefact-id": sourceArtefactId
  };
}

// Date#toISOString is not used: under Gatling's GraalJS, Date formatting called from concurrent virtual users returned
// corrupted strings (wrong years, unparseable values), which CaTH rightly rejected with 400. Integer arithmetic is safe.
// Civil-from-days is Howard Hinnant's algorithm (https://howardhinnant.github.io/date_algorithms.html#civil_from_days).
function toIsoString(epochMs: number): string {
  const days = Math.floor(epochMs / DAY_MS);
  const msOfDay = epochMs - days * DAY_MS;

  const shifted = days + 719468;
  const era = Math.floor(shifted / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365);
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1;
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);

  const hours = Math.floor(msOfDay / 3_600_000);
  const minutes = Math.floor((msOfDay % 3_600_000) / 60_000);
  const seconds = Math.floor((msOfDay % 60_000) / 1000);
  const millis = msOfDay % 1000;

  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}T${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millis, 3)}Z`;
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

export interface PublicationSlot {
  courtId: string;
  contentDate: string;
  displayFrom: string;
  displayTo: string;
}
