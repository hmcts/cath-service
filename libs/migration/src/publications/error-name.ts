// Error messages can carry record values, so logs name only the error's type
export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
