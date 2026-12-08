import { countFailuresByReason, type FailureReasonCount, type FailureRecord, findFailuresPageByReason } from "./run-queries.js";

// One section per reason in the run, in the area's reason order with unknown codes last. Only the requested reason
// is expanded at the requested page; a reason not in the run is ignored, and every other section is at page 1.
export async function findFailureSections(runId: string, options: FailureSectionOptions): Promise<FailureSection[]> {
  const counts = orderByReason(await countFailuresByReason(runId), options.reasonOrder);
  const expandedReason = counts.some((count) => count.reason === options.reason) ? options.reason : undefined;

  return Promise.all(
    counts.map(async ({ reason, total, withDetail }) => {
      const isExpanded = reason === expandedReason;
      const totalPages = Math.max(1, Math.ceil(total / options.pageSize));
      const page = isExpanded ? Math.min(Math.max(1, options.page), totalPages) : 1;
      const failures = await findFailuresPageByReason(runId, reason, page, options.pageSize);
      return { reason, total, page, totalPages, hasDetail: withDetail > 0, isExpanded, failures };
    })
  );
}

function orderByReason(counts: FailureReasonCount[], reasonOrder: string[]): FailureReasonCount[] {
  const rank = (reason: string) => (reasonOrder.includes(reason) ? reasonOrder.indexOf(reason) : reasonOrder.length);
  return [...counts].sort((a, b) => rank(a.reason) - rank(b.reason) || a.reason.localeCompare(b.reason));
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
