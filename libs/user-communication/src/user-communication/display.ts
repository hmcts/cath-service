import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import type { CommunicationTarget } from "./management-service.js";
import type { CommunicationType, SelectOption } from "./model.js";

const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London"
};

export function formatCommunicationType(communicationType: CommunicationType, locale: string): string {
  return labelsFor(locale).types[communicationType];
}

export function formatTargets(targets: CommunicationTarget[], locale: string): string[] {
  const labels = labelsFor(locale);
  return targets.map((target) => (target.isFound ? describeTarget(target, locale) : `${describeTarget(target, locale)} ${labels.notFoundSuffix}`));
}

export function formatLastUpdated(date: Date, locale: string): string {
  return date.toLocaleString(locale === "cy" ? "cy-GB" : "en-GB", DATE_TIME_OPTIONS);
}

export function typeOptions(locale: string): SelectOption[] {
  return Object.entries(labelsFor(locale).types).map(([value, text]) => ({ value, text }));
}

export function roleOptions(locale: string): SelectOption[] {
  return Object.entries(labelsFor(locale).roles).map(([value, text]) => ({ value, text }));
}

export function provenanceOptions(locale: string): SelectOption[] {
  return Object.entries(labelsFor(locale).provenances).map(([value, text]) => ({ value, text }));
}

function labelsFor(locale: string): typeof en {
  return locale === "cy" ? cy : en;
}

function describeTarget(target: CommunicationTarget, locale: string): string {
  const labels = labelsFor(locale);

  switch (target.kind) {
    case "role":
      return (labels.roles as Record<string, string>)[target.value] ?? target.value;
    case "provenance":
      return (labels.provenances as Record<string, string>)[target.value] ?? target.value;
    default:
      return (locale === "cy" && target.welshName ? target.welshName : target.name) ?? target.value;
  }
}
