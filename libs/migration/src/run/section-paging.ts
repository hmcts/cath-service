// The area's reason order, with codes it does not know last, alphabetically
export function orderByReason<T extends { reason: string }>(counts: T[], reasonOrder: string[]): T[] {
  const rank = (reason: string) => (reasonOrder.includes(reason) ? reasonOrder.indexOf(reason) : reasonOrder.length);
  return [...counts].sort((a, b) => rank(a.reason) - rank(b.reason) || a.reason.localeCompare(b.reason));
}

export function clampPage(requested: number, total: number, pageSize: number): { page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return { page: Math.min(Math.max(1, requested), totalPages), totalPages };
}
