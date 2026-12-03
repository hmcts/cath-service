import { countNotesByReason, findNotesPageByReason, type NoteRecord } from "./run-queries.js";
import { clampPage, orderByReason } from "./section-paging.js";

// As findFailureSections, for one kind of note: one section per reason in the run, in the given order with unknown
// codes last, and only the requested reason expanded at the requested page
export async function findNoteSections(runId: string, options: NoteSectionOptions): Promise<NoteSection[]> {
  const counts = orderByReason(await countNotesByReason(runId, options.kind), options.reasonOrder);
  const expandedReason = counts.some((count) => count.reason === options.reason) ? options.reason : undefined;

  return Promise.all(
    counts.map(async ({ reason, total }) => {
      const isExpanded = reason === expandedReason;
      const { page, totalPages } = clampPage(isExpanded ? options.page : 1, total, options.pageSize);
      const notes = await findNotesPageByReason(runId, options.kind, reason, page, options.pageSize);
      return { reason, total, page, totalPages, isExpanded, notes };
    })
  );
}

export interface NoteSectionOptions {
  kind: string;
  reasonOrder: string[];
  reason?: string;
  page: number;
  pageSize: number;
}

export interface NoteSection {
  reason: string;
  total: number;
  page: number;
  totalPages: number;
  isExpanded: boolean;
  notes: NoteRecord[];
}
