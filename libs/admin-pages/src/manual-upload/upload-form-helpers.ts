import { getLocationByName } from "@hmcts/location";
import type { DateInput } from "@hmcts/web-core";
import type { UploadFormData } from "./model.js";

export function hasValue(val: string | null | undefined): boolean {
  return val !== undefined && val !== null && val !== "" && val.toString().trim() !== "";
}

export function parseDateInput(body: Record<string, string>, prefix: string): DateInput | undefined {
  const day = body[`${prefix}-day`];
  const month = body[`${prefix}-month`];
  const year = body[`${prefix}-year`];

  return hasValue(day) || hasValue(month) || hasValue(year) ? { day: day || "", month: month || "", year: year || "" } : undefined;
}

export function transformDateFields(body: Record<string, string>): UploadFormData {
  return {
    locationId: body.locationId,
    locationName: body["court-display"],
    listType: body.listType,
    hearingStartDate: parseDateInput(body, "hearingStartDate"),
    sensitivity: body.sensitivity,
    language: body.language,
    displayFrom: parseDateInput(body, "displayFrom"),
    displayTo: parseDateInput(body, "displayTo")
  };
}

// The court field only posts an id once the court autocomplete has loaded every location. Without JavaScript, or
// when the form is sent before that finishes, it posts the court's name as locationId instead, so an exact name is
// resolved to its id here rather than rejected as an invalid court.
export async function resolveLocationIdFromName(formData: UploadFormData): Promise<UploadFormData> {
  const locationId = formData.locationId?.trim() ?? "";
  if (locationId !== "" && !Number.isNaN(Number(locationId))) {
    return formData;
  }

  const name = locationId || formData.locationName?.trim() || "";
  if (!name) {
    return formData;
  }

  const location = await getLocationByName(name);
  return location ? { ...formData, locationId: String(location.locationId), locationName: location.name } : formData;
}

export function selectOption<T extends { value: string }>(options: T[], selectedValue: string | undefined): (T & { selected: boolean })[] {
  return options.map((item) => ({ ...item, selected: item.value === selectedValue }));
}
