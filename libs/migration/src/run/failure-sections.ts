import { countFailuresByReason, type FailureRecord, findFailuresPageByReason } from "./run-queries.js";
import { clampPage, orderByReason } from "./section-paging.js";

// One section per reason in the run, in the area's reason order with unknown codes last. Only the requested reason
// is expanded at the requested page; a reason not in the run is ignored, and every other section is at page 1.
export async function findFailureSections(runId: string, options: FailureSectionOptions): Promise<FailureSection[]> {
  const counts = orderByReason(await countFailuresByReason(runId), options.reasonOrder);
  const expandedReason = counts.some((count) => count.reason === options.reason) ? options.reason : undefined;

  return Promise.all(
    counts.map(async ({ reason, total, withDetail }) => {
      const isExpanded = reason === expandedReason;
      const { page, totalPages } = clampPage(isExpanded ? options.page : 1, total, options.pageSize);
      const failures = await findFailuresPageByReason(runId, reason, page, options.pageSize);
      return { reason, total, page, totalPages, hasDetail: withDetail > 0, isExpanded, failures };
    })
  );
}

export interface FailureSectionOptions {
  reasonOrder: string[];
  reason?: string;
  page: number;
  pageSize: number;
}

export interface FailureSection {
  reason: string;
  total: number;
  page: number;
  totalPages: number;
  hasDetail: boolean;
  isExpanded: boolean;
  failures: FailureRecord[];
}
