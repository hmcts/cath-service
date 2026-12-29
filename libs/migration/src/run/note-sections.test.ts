import { beforeEach, describe, expect, it, vi } from "vitest";
import { findNoteSections } from "./note-sections.js";
import { countNotesByReason, findNotesPageByReason } from "./run-queries.js";

vi.mock("./run-queries.js", () => ({
  countNotesByReason: vi.fn(),
  findNotesPageByReason: vi.fn()
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const KIND = "NOT_MIGRATED";
const REASON_ORDER = ["TEST_LOCATION", "NO_MATCH_LOCATION", "TEST_PROVENANCE"];
const PAGE_SIZE = 50;

function count(reason: string, total: number) {
  return { reason, total };
}

describe("findNoteSections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findNotesPageByReason).mockImplementation(async (_runId, kind, reason, page) => [
      { recordType: "ARTEFACT", sourceId: `${reason}-${page}`, kind, reason, detail: null }
    ]);
  });

  it("should return one section per reason of the kind, in the reason order with unknown codes last", async () => {
    // Arrange
    vi.mocked(countNotesByReason).mockResolvedValue([
      count("TEST_PROVENANCE", 2),
      count("NEW_REASON", 1),
      count("TEST_LOCATION", 3),
      count("ANOTHER_NEW_REASON", 1)
    ]);

    // Act
    const sections = await findNoteSections(RUN_ID, { kind: KIND, reasonOrder: REASON_ORDER, page: 1, pageSize: PAGE_SIZE });

    // Assert
    expect(sections.map((section) => section.reason)).toEqual(["TEST_LOCATION", "TEST_PROVENANCE", "ANOTHER_NEW_REASON", "NEW_REASON"]);
    expect(countNotesByReason).toHaveBeenCalledWith(RUN_ID, KIND);
  });

  it("should return no sections for a run with no notes of the kind", async () => {
    // Arrange
    vi.mocked(countNotesByReason).mockResolvedValue([]);

    // Act
    const sections = await findNoteSections(RUN_ID, { kind: KIND, reasonOrder: REASON_ORDER, reason: "TEST_LOCATION", page: 2, pageSize: PAGE_SIZE });

    // Assert
    expect(sections).toEqual([]);
    expect(findNotesPageByReason).not.toHaveBeenCalled();
  });

  it("should expand the requested reason at the requested page and keep the others collapsed at page 1", async () => {
    // Arrange
    vi.mocked(countNotesByReason).mockResolvedValue([count("TEST_LOCATION", 3), count("NO_MATCH_LOCATION", 120)]);

    // Act
    const sections = await findNoteSections(RUN_ID, { kind: KIND, reasonOrder: REASON_ORDER, reason: "NO_MATCH_LOCATION", page: 2, pageSize: PAGE_SIZE });

    // Assert
    expect(sections).toEqual([
      { reason: "TEST_LOCATION", total: 3, page: 1, totalPages: 1, isExpanded: false, notes: [expect.objectContaining({ sourceId: "TEST_LOCATION-1" })] },
      {
        reason: "NO_MATCH_LOCATION",
        total: 120,
        page: 2,
        totalPages: 3,
        isExpanded: true,
        notes: [expect.objectContaining({ sourceId: "NO_MATCH_LOCATION-2" })]
      }
    ]);
    expect(findNotesPageByReason).toHaveBeenCalledWith(RUN_ID, KIND, "TEST_LOCATION", 1, PAGE_SIZE);
    expect(findNotesPageByReason).toHaveBeenCalledWith(RUN_ID, KIND, "NO_MATCH_LOCATION", 2, PAGE_SIZE);
  });

  it.each([
    { requested: 9, expected: 3 },
    { requested: 0, expected: 1 },
    { requested: -4, expected: 1 }
  ])("should clamp page $requested of a 3-page reason to $expected", async ({ requested, expected }) => {
    // Arrange
    vi.mocked(countNotesByReason).mockResolvedValue([count("NO_MATCH_LOCATION", 101)]);

    // Act
    const [section] = await findNoteSections(RUN_ID, {
      kind: KIND,
      reasonOrder: REASON_ORDER,
      reason: "NO_MATCH_LOCATION",
      page: requested,
      pageSize: PAGE_SIZE
    });

    // Assert
    expect(section).toEqual(expect.objectContaining({ page: expected, totalPages: 3, isExpanded: true }));
    expect(findNotesPageByReason).toHaveBeenCalledWith(RUN_ID, KIND, "NO_MATCH_LOCATION", expected, PAGE_SIZE);
  });

  it.each([undefined, "TEST_PROVENANCE", "test_location"])("should collapse every section at page 1 when the reason is %s", async (reason) => {
    // Arrange
    vi.mocked(countNotesByReason).mockResolvedValue([count("TEST_LOCATION", 3), count("NO_MATCH_LOCATION", 120)]);

    // Act
    const sections = await findNoteSections(RUN_ID, { kind: KIND, reasonOrder: REASON_ORDER, reason, page: 2, pageSize: PAGE_SIZE });

    // Assert
    expect(sections.map(({ page, isExpanded }) => ({ page, isExpanded }))).toEqual([
      { page: 1, isExpanded: false },
      { page: 1, isExpanded: false }
    ]);
  });
});
