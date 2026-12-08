import { beforeEach, describe, expect, it, vi } from "vitest";
import { findFailureSections } from "./failure-sections.js";
import { countFailuresByReason, findFailuresPageByReason } from "./run-queries.js";

vi.mock("./run-queries.js", () => ({
  countFailuresByReason: vi.fn(),
  findFailuresPageByReason: vi.fn()
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const REASON_ORDER = ["UNMAPPED_ROLE", "LOCATION_NOT_FOUND", "UNMAPPED_SEARCH_TYPE"];
const PAGE_SIZE = 50;

function count(reason: string, total: number, withDetail = 0) {
  return { reason, total, withDetail };
}

describe("findFailureSections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findFailuresPageByReason).mockImplementation(async (_runId, reason, page) => [
      { recordType: "USER", sourceId: `${reason}-${page}`, parentSourceId: null, reason, detail: null }
    ]);
  });

  it("should return one section per reason in the run, in the reason order with unknown codes last", async () => {
    // Arrange
    vi.mocked(countFailuresByReason).mockResolvedValue([
      count("UNMAPPED_SEARCH_TYPE", 2),
      count("NEW_REASON", 1),
      count("UNMAPPED_ROLE", 3),
      count("ANOTHER_NEW_REASON", 1)
    ]);

    // Act
    const sections = await findFailureSections(RUN_ID, { reasonOrder: REASON_ORDER, page: 1, pageSize: PAGE_SIZE });

    // Assert
    expect(sections.map((section) => section.reason)).toEqual(["UNMAPPED_ROLE", "UNMAPPED_SEARCH_TYPE", "ANOTHER_NEW_REASON", "NEW_REASON"]);
    expect(countFailuresByReason).toHaveBeenCalledWith(RUN_ID);
  });

  it("should return no sections for a run with no failures", async () => {
    // Arrange
    vi.mocked(countFailuresByReason).mockResolvedValue([]);

    // Act
    const sections = await findFailureSections(RUN_ID, { reasonOrder: REASON_ORDER, reason: "UNMAPPED_ROLE", page: 2, pageSize: PAGE_SIZE });

    // Assert
    expect(sections).toEqual([]);
    expect(findFailuresPageByReason).not.toHaveBeenCalled();
  });

  it("should expand the requested reason at the requested page and keep the others collapsed at page 1", async () => {
    // Arrange
    vi.mocked(countFailuresByReason).mockResolvedValue([count("UNMAPPED_ROLE", 3, 3), count("LOCATION_NOT_FOUND", 120)]);

    // Act
    const sections = await findFailureSections(RUN_ID, { reasonOrder: REASON_ORDER, reason: "LOCATION_NOT_FOUND", page: 2, pageSize: PAGE_SIZE });

    // Assert
    expect(sections).toEqual([
      {
        reason: "UNMAPPED_ROLE",
        total: 3,
        page: 1,
        totalPages: 1,
        hasDetail: true,
        isExpanded: false,
        failures: [expect.objectContaining({ sourceId: "UNMAPPED_ROLE-1" })]
      },
      {
        reason: "LOCATION_NOT_FOUND",
        total: 120,
        page: 2,
        totalPages: 3,
        hasDetail: false,
        isExpanded: true,
        failures: [expect.objectContaining({ sourceId: "LOCATION_NOT_FOUND-2" })]
      }
    ]);
    expect(findFailuresPageByReason).toHaveBeenCalledWith(RUN_ID, "UNMAPPED_ROLE", 1, PAGE_SIZE);
    expect(findFailuresPageByReason).toHaveBeenCalledWith(RUN_ID, "LOCATION_NOT_FOUND", 2, PAGE_SIZE);
  });

  it.each([
    { requested: 9, expected: 3 },
    { requested: 0, expected: 1 },
    { requested: -4, expected: 1 }
  ])("should clamp page $requested of a 3-page reason to $expected", async ({ requested, expected }) => {
    // Arrange
    vi.mocked(countFailuresByReason).mockResolvedValue([count("LOCATION_NOT_FOUND", 101)]);

    // Act
    const [section] = await findFailureSections(RUN_ID, { reasonOrder: REASON_ORDER, reason: "LOCATION_NOT_FOUND", page: requested, pageSize: PAGE_SIZE });

    // Assert
    expect(section).toEqual(expect.objectContaining({ page: expected, totalPages: 3, isExpanded: true }));
    expect(findFailuresPageByReason).toHaveBeenCalledWith(RUN_ID, "LOCATION_NOT_FOUND", expected, PAGE_SIZE);
  });

  it.each([undefined, "WRITE_FAILED", "location_not_found"])("should collapse every section at page 1 when the reason is %s", async (reason) => {
    // Arrange
    vi.mocked(countFailuresByReason).mockResolvedValue([count("UNMAPPED_ROLE", 3), count("LOCATION_NOT_FOUND", 120)]);

    // Act
    const sections = await findFailureSections(RUN_ID, { reasonOrder: REASON_ORDER, reason, page: 2, pageSize: PAGE_SIZE });

    // Assert
    expect(sections.map(({ page, isExpanded }) => ({ page, isExpanded }))).toEqual([
      { page: 1, isExpanded: false },
      { page: 1, isExpanded: false }
    ]);
  });

  it("should show the detail column for a reason when any of its failures, on any page, has a detail", async () => {
    // Arrange
    vi.mocked(countFailuresByReason).mockResolvedValue([count("UNMAPPED_ROLE", 120, 1), count("LOCATION_NOT_FOUND", 2, 0)]);

    // Act
    const sections = await findFailureSections(RUN_ID, { reasonOrder: REASON_ORDER, page: 1, pageSize: PAGE_SIZE });

    // Assert
    expect(sections.map(({ reason, hasDetail }) => ({ reason, hasDetail }))).toEqual([
      { reason: "UNMAPPED_ROLE", hasDetail: true },
      { reason: "LOCATION_NOT_FOUND", hasDetail: false }
    ]);
  });
});
