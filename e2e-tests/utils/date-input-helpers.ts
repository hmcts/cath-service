import type { Page } from "@playwright/test";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// The upload forms only accept two-digit day and month values
export async function fillDate(page: Page, prefix: string, date: Date) {
  await page.fill(`input[name="${prefix}-day"]`, String(date.getDate()).padStart(2, "0"));
  await page.fill(`input[name="${prefix}-month"]`, String(date.getMonth() + 1).padStart(2, "0"));
  await page.fill(`input[name="${prefix}-year"]`, String(date.getFullYear()));
}

export function daysFromToday(days: number): Date {
  return new Date(Date.now() + days * ONE_DAY_MS);
}
