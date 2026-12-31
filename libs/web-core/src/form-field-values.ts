// A form field or query parameter arrives as one value, as an array when it is repeated, or not at all
export function toArray<T>(value: T | T[] | null | undefined): T[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value ? [value] : [];
}

// A yes/no radio posts "true" or "false"; anything else means the question was not answered
export function parseOptionalBoolean(value: unknown): boolean | null {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return null;
}
