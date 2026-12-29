import fs from "node:fs";
import path from "node:path";

const PREFIX_FILE = path.join(process.cwd(), ".test-prefix");

export function generateTestPrefix(): string {
  const timestamp = Date.now();
  return `E2E_${timestamp}_`;
}

export function setTestPrefix(prefix: string): void {
  fs.writeFileSync(PREFIX_FILE, prefix, "utf-8");
}

export function getTestPrefix(): string {
  if (!fs.existsSync(PREFIX_FILE)) {
    throw new Error("Test prefix not found. Ensure global-setup has run.");
  }
  return fs.readFileSync(PREFIX_FILE, "utf-8").trim();
}

// The prefix is E2E_<epoch ms>_, set when global-setup starts the run
export function getTestRunStartedAt(): Date {
  const match = /^E2E_(\d+)_$/.exec(getTestPrefix());
  return match ? new Date(Number(match[1])) : new Date();
}

export function clearTestPrefix(): void {
  if (fs.existsSync(PREFIX_FILE)) {
    fs.unlinkSync(PREFIX_FILE);
  }
}

export function prefixName(name: string): string {
  return `${getTestPrefix()}${name}`;
}

export function prefixEmail(email: string): string {
  const prefix = getTestPrefix();
  const [localPart, domain] = email.split("@");
  return `${prefix}${localPart}@${domain}`;
}

/**
 * Generate a test email with prefix and @test.hmcts.net domain.
 * Use this for creating test users, subscriptions, etc.
 * Format: E2E_{timestamp}_{localPart}@test.hmcts.net
 */
export function generateTestEmail(localPart: string): string {
  return `${getTestPrefix()}${localPart}@test.hmcts.net`;
}
