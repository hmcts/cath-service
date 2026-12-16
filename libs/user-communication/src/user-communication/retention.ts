import { deleteCommunicationsUpdatedBefore } from "./management-queries.js";

const RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function deleteExpiredCommunications(now: Date = new Date()): Promise<{ cutoff: Date; deleted: number }> {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
  const deleted = await deleteCommunicationsUpdatedBefore(cutoff);

  return { cutoff, deleted };
}
