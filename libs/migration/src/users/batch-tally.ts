import type { NewFailure, TallyCounts } from "../run/run-queries.js";
import { RECORD_TYPE } from "./mapping.js";

export const USER_RECORD_TYPES = [RECORD_TYPE.USER, RECORD_TYPE.SUBSCRIPTION];

export function emptyTallies(): UserTallies {
  return { USER: { migrated: 0, skipped: 0, failed: 0 }, SUBSCRIPTION: { migrated: 0, skipped: 0, failed: 0 } };
}

export function addTallies(total: UserTallies, batch: UserTallies): UserTallies {
  const sum = (recordType: keyof UserTallies) => ({
    migrated: total[recordType].migrated + batch[recordType].migrated,
    skipped: total[recordType].skipped + batch[recordType].skipped,
    failed: total[recordType].failed + batch[recordType].failed
  });
  return { USER: sum("USER"), SUBSCRIPTION: sum("SUBSCRIPTION") };
}

export type UserTallies = Record<(typeof USER_RECORD_TYPES)[number], TallyCounts>;

export interface BatchResult {
  tallies: UserTallies;
  failures: NewFailure[];
  processed: number;
}
