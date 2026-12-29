import { OTHER_SOURCE_SYSTEM, type PublicationMigrationOptions, SOURCE_SYSTEMS } from "./options-validation.js";
import type { DayRange, SourcePublication } from "./source.js";

const DAY_MS = 24 * 60 * 60 * 1000;
// OG CaTH records payloadSize in kilobytes (to be confirmed with SDS); every conversion to bytes goes through this
export const OG_PAYLOAD_SIZE_UNIT_BYTES = 1024;
const NAMED_SOURCE_SYSTEMS: string[] = SOURCE_SYSTEMS.filter((system) => system !== OTHER_SOURCE_SYSTEM);

// An individual publication is selected on its ID alone, so an admin can fix one that the filters would leave out
export function filterPublications(publications: SourcePublication[], options: PublicationMigrationOptions, now = new Date()): SourcePublication[] {
  if (options.scope === "INDIVIDUAL") {
    const match = findPublication(publications, options.artefactId);
    return match ? [match] : [];
  }

  return publications.filter(
    (publication) =>
      matchesSourceSystems(publication, options.sourceSystems) &&
      (options.includeExpired || !isExpired(publication, now)) &&
      (options.locationId === undefined || publication.locationId === String(options.locationId)) &&
      (options.scope === "ALL" || isInDateRange(publication, options.dateFrom, options.dateTo))
  );
}

export function findPublication(publications: SourcePublication[], artefactId: string): SourcePublication | undefined {
  const id = artefactId.toLowerCase();
  return publications.find((publication) => publication.artefactId.toLowerCase() === id);
}

export function isExpired(publication: SourcePublication, now = new Date()): boolean {
  const displayTo = toTime(publication.displayTo);
  return displayTo !== undefined && displayTo < now.getTime();
}

// The day (UTC) each artefact was last received, as the files endpoint filters on it. Days are in order; an artefact
// with no readable last received date is under "", because its files cannot be fetched.
export function groupByLastReceivedDay(publications: SourcePublication[]): [day: string, publications: SourcePublication[]][] {
  const days = new Map<string, SourcePublication[]>();
  for (const publication of publications) {
    const time = toTime(publication.lastReceivedDate);
    const day = time === undefined ? "" : new Date(time).toISOString().slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), publication]);
  }
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
}

// The day before and the day after, so an artefact PIP files under a neighbouring day (London time, or an exclusive
// "to" date) is still in the manifest
export function neighbouringDays(day: string): DayRange {
  const shift = (days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
  return { from: shift(-1), to: shift(1) };
}

export function summariseSource(publications: SourcePublication[]): SourceSummary {
  const byProvenance: Record<string, number> = {};
  for (const publication of publications) {
    const provenance = publication.provenance || OTHER_SOURCE_SYSTEM;
    byProvenance[provenance] = (byProvenance[provenance] ?? 0) + 1;
  }
  return {
    artefacts: publications.length,
    flatFiles: publications.filter((publication) => publication.isFlatFile === true).length,
    payloadKb: publications.reduce((total, publication) => total + (publication.payloadSize ?? 0), 0),
    byProvenance
  };
}

export function payloadSizeToBytes(payloadSize: number): number {
  return Math.round(payloadSize * OG_PAYLOAD_SIZE_UNIT_BYTES);
}

export function toLondonDay(value: string | null | undefined): string | undefined {
  const time = toTime(value);
  if (time === undefined) return undefined;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(time));
}

// The content date, or any part of the display period, falls between the dates (inclusive, as London calendar days)
function isInDateRange(publication: SourcePublication, from: string, to: string): boolean {
  const contentDay = toLondonDay(publication.contentDate);
  if (contentDay && contentDay >= from && contentDay <= to) return true;

  const displayFromDay = toLondonDay(publication.displayFrom);
  const displayToDay = toLondonDay(publication.displayTo);
  if (!displayFromDay && !displayToDay) return false;
  return (!displayFromDay || displayFromDay <= to) && (!displayToDay || displayToDay >= from);
}

function matchesSourceSystems(publication: SourcePublication, sourceSystems: string[]): boolean {
  if (sourceSystems.length === 0) return true;
  const provenance = publication.provenance ?? "";
  if (sourceSystems.includes(provenance)) return true;
  return sourceSystems.includes(OTHER_SOURCE_SYSTEM) && !NAMED_SOURCE_SYSTEMS.includes(provenance);
}

function toTime(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

export interface SourceSummary {
  artefacts: number;
  flatFiles: number;
  // OG CaTH's payloadSize, which it records in kilobytes
  payloadKb: number;
  byProvenance: Record<string, number>;
}
