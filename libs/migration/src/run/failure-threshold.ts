// Decision 2: stop when failed users exceed 10% of processed users once at least 100 have been processed, or reach
// 500 in total. Subscription failures do not count, and dry runs never stop, so they report every failure.
export const MIN_PROCESSED_FOR_RATE = 100;
export const MAX_FAILURE_RATE = 0.1;
export const MAX_FAILED_USERS = 500;

export function isThresholdExceeded({ processedUsers, failedUsers, isDryRun }: ThresholdInput): boolean {
  if (isDryRun) return false;
  if (failedUsers >= MAX_FAILED_USERS) return true;
  return processedUsers >= MIN_PROCESSED_FOR_RATE && failedUsers > processedUsers * MAX_FAILURE_RATE;
}

interface ThresholdInput {
  processedUsers: number;
  failedUsers: number;
  isDryRun: boolean;
}
