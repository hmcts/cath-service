import { countCleanupMatches, listSourceSystems, runCleanup } from "@hmcts/test-data-cleanup";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuditLogAction, logAction } from "../audit-log/logger.js";
import {
  findDecidedRequests,
  findPendingRequests,
  findRequestById,
  insertRequestWithAudit,
  recordCompletion,
  rejectWithAudit,
  startRunWithAudit
} from "./queries.js";
import {
  approveAndRun,
  getRequest,
  getRequestWithLiveCounts,
  getSourceSystemOptions,
  listHistory,
  listPending,
  raiseRequest,
  rejectRequest,
  validateCleanupRequestCriteria
} from "./service.js";

vi.mock("@hmcts/test-data-cleanup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/test-data-cleanup")>();
  return {
    ...actual,
    countCleanupMatches: vi.fn(),
    listSourceSystems: vi.fn(),
    runCleanup: vi.fn()
  };
});

vi.mock("@hmcts/publication", () => ({
  PROVENANCE_LABELS: { MANUAL_UPLOAD: "Manual Upload", CP_CATH: "CP-CaTH" }
}));

vi.mock("../audit-log/logger.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../audit-log/logger.js")>()),
  logAction: vi.fn()
}));

vi.mock("./queries.js", () => ({
  insertRequestWithAudit: vi.fn(),
  startRunWithAudit: vi.fn(),
  rejectWithAudit: vi.fn(),
  recordCompletion: vi.fn(),
  findRequestById: vi.fn(),
  findPendingRequests: vi.fn(),
  findDecidedRequests: vi.fn()
}));

const REQUEST_ID = "6f1c2c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const REQUESTER = { id: "requester-id", email: "requester@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const APPROVER = { id: "approver-id", email: "approver@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const REQUESTED_AT = new Date("2026-12-01T10:00:00.000Z");

function counts(overrides: Record<string, number> = {}) {
  return {
    artefacts: 0,
    subscriptions: 0,
    users: 0,
    locations: 0,
    listTypes: 0,
    subJurisdictions: 0,
    jurisdictions: 0,
    regions: 0,
    mediaApplications: 0,
    thirdPartyUsers: 0,
    ...overrides
  };
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: REQUEST_ID,
    prefix: "E2E_123_",
    dataTypes: ["artefacts", "users"],
    createdFrom: new Date("2026-01-01T00:00:00.000Z"),
    createdTo: null,
    sourceSystems: [],
    previewCounts: counts({ artefacts: 2, users: 1 }),
    deletedCounts: null,
    failures: null,
    status: "PENDING_APPROVAL",
    requestedById: REQUESTER.id,
    requestedByEmail: REQUESTER.email,
    requestedAt: REQUESTED_AT,
    decidedById: null,
    decidedByEmail: null,
    decidedAt: null,
    completedAt: null,
    ...overrides
  } as any;
}

function runResult(overrides: Record<string, unknown> = {}) {
  return {
    deleted: counts({ artefacts: 2, users: 1 }),
    blobFiles: { artefact: 2, publications: 1 },
    blobFailures: [],
    failures: [],
    skippedSteps: [],
    ...overrides
  } as any;
}

describe("test data clean-up service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findRequestById).mockResolvedValue(row());
    vi.mocked(countCleanupMatches).mockResolvedValue(counts({ artefacts: 2, users: 1 }));
    vi.mocked(startRunWithAudit).mockResolvedValue(true);
    vi.mocked(rejectWithAudit).mockResolvedValue(true);
    vi.mocked(runCleanup).mockResolvedValue(runResult());
    vi.mocked(recordCompletion).mockImplementation(async (_id, data) =>
      row({ status: data.status, deletedCounts: data.deletedCounts, failures: data.failures })
    );
  });

  describe("getSourceSystemOptions", () => {
    it("should label known provenance values and fall back to the raw value", async () => {
      // Arrange
      vi.mocked(listSourceSystems).mockResolvedValue(["CP_CATH", "MANUAL_UPLOAD", "SOME_NEW_SYSTEM"]);

      // Act
      const options = await getSourceSystemOptions();

      // Assert
      expect(options).toEqual([
        { value: "CP_CATH", text: "CP-CaTH" },
        { value: "MANUAL_UPLOAD", text: "Manual Upload" },
        { value: "SOME_NEW_SYSTEM", text: "SOME_NEW_SYSTEM" }
      ]);
    });
  });

  describe("validateCleanupRequestCriteria", () => {
    it("should validate source systems against the stored provenance values", async () => {
      // Arrange
      vi.mocked(listSourceSystems).mockResolvedValue(["SNL"]);

      // Act
      const valid = await validateCleanupRequestCriteria({ prefix: "E2E_123_", dataTypes: "artefacts", sourceSystems: "SNL" });
      const invalid = await validateCleanupRequestCriteria({ prefix: "E2E_123_", dataTypes: "artefacts", sourceSystems: "PDDA" });

      // Assert
      expect(valid.isValid).toBe(true);
      expect(invalid).toEqual({ isValid: false, errors: [{ field: "sourceSystems", code: "source-system-invalid" }] });
    });
  });

  describe("raiseRequest", () => {
    it("should store a pending request with its criteria and preview counts, audited in the same write", async () => {
      // Arrange
      vi.mocked(insertRequestWithAudit).mockImplementation(async (data) => row({ id: data.id }));
      const criteria = { prefix: "E2E_123_", dataTypes: ["artefacts" as const, "users" as const], createdFrom: "2026-01-01", sourceSystems: [] };

      // Act
      const view = await raiseRequest(criteria, counts({ artefacts: 2, users: 1 }), REQUESTER);

      // Assert
      const [data, audit] = vi.mocked(insertRequestWithAudit).mock.calls[0];
      expect(data).toEqual(
        expect.objectContaining({
          prefix: "E2E_123_",
          dataTypes: ["artefacts", "users"],
          createdFrom: new Date("2026-01-01T00:00:00.000Z"),
          createdTo: undefined,
          sourceSystems: [],
          previewCounts: counts({ artefacts: 2, users: 1 }),
          requestedById: REQUESTER.id,
          requestedByEmail: REQUESTER.email
        })
      );
      expect(audit).toEqual(
        expect.objectContaining({
          userId: REQUESTER.id,
          userEmail: REQUESTER.email,
          userRole: "SYSTEM_ADMIN",
          action: AuditLogAction.TEST_DATA_CLEANUP_REQUEST
        })
      );
      expect(audit.details).toContain(`Request ID: ${data.id}`);
      expect(audit.details).toContain("Prefix: E2E_123_");
      expect(audit.details).toContain("Created from: 2026-01-01");
      expect(audit.details).toContain("artefacts=2");
      expect(audit.details).toContain("(total 3)");
      expect(view).toEqual(expect.objectContaining({ id: data.id, status: "PENDING_APPROVAL", previewTotal: 3 }));
    });

    it("should default the audit role and provenance when the actor has none", async () => {
      // Arrange
      vi.mocked(insertRequestWithAudit).mockResolvedValue(row());

      // Act
      await raiseRequest({ prefix: "E2E_123_", dataTypes: ["users"], sourceSystems: [] }, counts(), { id: "x", email: "x@example.com" });

      // Assert
      expect(vi.mocked(insertRequestWithAudit).mock.calls[0][1]).toEqual(expect.objectContaining({ userRole: "SYSTEM_ADMIN", userProvenance: "azure-ad" }));
    });
  });

  describe("approveAndRun", () => {
    it("should start the run, delete, record the outcome and audit approval and run", async () => {
      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(startRunWithAudit).toHaveBeenCalledWith(
        REQUEST_ID,
        APPROVER,
        expect.objectContaining({ action: AuditLogAction.TEST_DATA_CLEANUP_APPROVE, userEmail: APPROVER.email })
      );
      expect(runCleanup).toHaveBeenCalledWith({
        prefix: "E2E_123_",
        dataTypes: ["artefacts", "users"],
        createdFrom: "2026-01-01",
        createdTo: undefined,
        sourceSystems: []
      });
      expect(vi.mocked(startRunWithAudit).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runCleanup).mock.invocationCallOrder[0]);
      expect(recordCompletion).toHaveBeenCalledWith(REQUEST_ID, {
        status: "COMPLETED",
        deletedCounts: { records: counts({ artefacts: 2, users: 1 }), blobFiles: { artefact: 2, publications: 1 } },
        failures: { steps: [], blobFailures: [], skippedSteps: [] }
      });
      const runAudit = vi.mocked(logAction).mock.calls[0][0];
      expect(runAudit.action).toBe(AuditLogAction.TEST_DATA_CLEANUP_RUN);
      expect(runAudit.details).toContain(`Requested by: ${REQUESTER.email}`);
      expect(runAudit.details).toContain(`Approved by: ${APPROVER.email}`);
      expect(runAudit.details).toContain("Blob files deleted: artefact=2, publications=1");
      expect(runAudit.details).toContain("Failures: none");
      expect(result.kind).toBe("approved");
      if (result.kind === "approved") {
        expect(result.request.deletedCounts).toEqual(counts({ artefacts: 2, users: 1 }));
        expect(result.request.deletedTotal).toBe(3);
        expect(result.request.blobFiles).toEqual({ artefact: 2, publications: 1 });
      }
    });

    it("should refuse self-approval without changing or deleting anything", async () => {
      // Act
      const result = await approveAndRun(REQUEST_ID, REQUESTER);

      // Assert
      expect(result).toEqual({ kind: "self-approval" });
      expect(startRunWithAudit).not.toHaveBeenCalled();
      expect(runCleanup).not.toHaveBeenCalled();
    });

    it.each(["REJECTED", "RUNNING", "COMPLETED", "COMPLETED_WITH_ERRORS"])("should refuse a request that is %s", async (status) => {
      // Arrange
      vi.mocked(findRequestById).mockResolvedValue(row({ status }));

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(result).toEqual({ kind: "not-pending", status });
      expect(runCleanup).not.toHaveBeenCalled();
    });

    it("should refuse when a live count is higher than the preview count", async () => {
      // Arrange
      vi.mocked(countCleanupMatches).mockResolvedValue(counts({ artefacts: 3, users: 0 }));

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(result).toEqual({ kind: "counts-increased", increased: ["artefacts"] });
      expect(startRunWithAudit).not.toHaveBeenCalled();
      expect(runCleanup).not.toHaveBeenCalled();
    });

    it("should run when live counts are lower than the preview counts", async () => {
      // Arrange
      vi.mocked(countCleanupMatches).mockResolvedValue(counts({ artefacts: 1 }));

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(result.kind).toBe("approved");
      expect(runCleanup).toHaveBeenCalled();
    });

    it("should report not-pending and not delete when another approval wins the atomic transition", async () => {
      // Arrange
      vi.mocked(startRunWithAudit).mockResolvedValue(false);
      vi.mocked(findRequestById)
        .mockResolvedValueOnce(row())
        .mockResolvedValueOnce(row({ status: "RUNNING" }));

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(result).toEqual({ kind: "not-pending", status: "RUNNING" });
      expect(runCleanup).not.toHaveBeenCalled();
    });

    it("should record completed with errors and audit the failures", async () => {
      // Arrange
      vi.mocked(runCleanup).mockResolvedValue(
        runResult({
          failures: [{ step: "regions", error: "DB error" }],
          blobFailures: [{ artefactId: "a-1", error: "Storage unavailable" }],
          skippedSteps: ["locations"]
        })
      );

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(recordCompletion).toHaveBeenCalledWith(REQUEST_ID, expect.objectContaining({ status: "COMPLETED_WITH_ERRORS" }));
      expect(vi.mocked(logAction).mock.calls[0][0].details).toContain(
        "Failures: regions: DB error, files for artefact a-1: Storage unavailable, locations: skipped"
      );
      if (result.kind === "approved") {
        expect(result.request.failures).toEqual([{ step: "regions", error: "DB error" }]);
        expect(result.request.blobFailures).toEqual([{ artefactId: "a-1", error: "Storage unavailable" }]);
        expect(result.request.skippedSteps).toEqual(["locations"]);
      }
    });

    it("should still return the outcome when the run audit write fails", async () => {
      // Arrange
      vi.mocked(logAction).mockRejectedValue(new Error("audit down"));
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(result.kind).toBe("approved");
      expect(consoleSpy).toHaveBeenCalled();
    });

    it("should audit the run before saving its result", async () => {
      // Act
      await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(vi.mocked(logAction).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(recordCompletion).mock.invocationCallOrder[0]);
    });

    it("should retry saving the result once and return the outcome when the retry succeeds", async () => {
      // Arrange
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const save = vi.mocked(recordCompletion).getMockImplementation();
      vi.mocked(recordCompletion).mockRejectedValueOnce(new Error("connection reset"));
      if (save) vi.mocked(recordCompletion).mockImplementationOnce(save);

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(recordCompletion).toHaveBeenCalledTimes(2);
      expect(result.kind).toBe("approved");
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining("(attempt 1 of 2)"), expect.any(Error));
      expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining("(attempt 2 of 2)"), expect.anything());
    });

    it("should report completion-not-recorded, with the run still audited, when saving the result keeps failing", async () => {
      // Arrange
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(recordCompletion).mockRejectedValue(new Error("database down"));

      // Act
      const result = await approveAndRun(REQUEST_ID, APPROVER);

      // Assert
      expect(result).toEqual({ kind: "completion-not-recorded" });
      expect(recordCompletion).toHaveBeenCalledTimes(2);
      expect(runCleanup).toHaveBeenCalledOnce();
      const runAudit = vi.mocked(logAction).mock.calls[0][0];
      expect(runAudit.action).toBe(AuditLogAction.TEST_DATA_CLEANUP_RUN);
      expect(runAudit.details).toContain("Blob files deleted: artefact=2, publications=1");
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining(`test data clean-up run ${REQUEST_ID} (attempt 2 of 2)`), expect.any(Error));
    });

    it.each(["not-a-uuid", REQUEST_ID])("should return not-found for unknown id %s", async (id) => {
      // Arrange
      vi.mocked(findRequestById).mockResolvedValue(null);

      // Act & Assert
      await expect(approveAndRun(id, APPROVER)).resolves.toEqual({ kind: "not-found" });
    });
  });

  describe("rejectRequest", () => {
    it("should reject a pending request and audit it as rejected", async () => {
      // Act
      const result = await rejectRequest(REQUEST_ID, APPROVER);

      // Assert
      expect(result).toEqual({ kind: "rejected", isWithdrawal: false });
      const [, , audit] = vi.mocked(rejectWithAudit).mock.calls[0];
      expect(audit.action).toBe(AuditLogAction.TEST_DATA_CLEANUP_REJECT);
      expect(audit.details).toContain(`Rejected by: ${APPROVER.email}`);
      expect(audit.details).toContain(`Requested by: ${REQUESTER.email}`);
      expect(runCleanup).not.toHaveBeenCalled();
    });

    it("should let the requester withdraw their own request", async () => {
      // Act
      const result = await rejectRequest(REQUEST_ID, REQUESTER);

      // Assert
      expect(result).toEqual({ kind: "rejected", isWithdrawal: true });
      expect(vi.mocked(rejectWithAudit).mock.calls[0][2].details).toContain(`Withdrawn by: ${REQUESTER.email}`);
    });

    it("should refuse a request that is no longer pending", async () => {
      // Arrange
      vi.mocked(findRequestById).mockResolvedValue(row({ status: "COMPLETED" }));

      // Act & Assert
      await expect(rejectRequest(REQUEST_ID, APPROVER)).resolves.toEqual({ kind: "not-pending", status: "COMPLETED" });
      expect(rejectWithAudit).not.toHaveBeenCalled();
    });

    it("should report not-pending when the atomic transition loses", async () => {
      // Arrange
      vi.mocked(rejectWithAudit).mockResolvedValue(false);
      vi.mocked(findRequestById)
        .mockResolvedValueOnce(row())
        .mockResolvedValueOnce(row({ status: "RUNNING" }));

      // Act & Assert
      await expect(rejectRequest(REQUEST_ID, APPROVER)).resolves.toEqual({ kind: "not-pending", status: "RUNNING" });
    });

    it("should return not-found for an unknown request", async () => {
      // Arrange
      vi.mocked(findRequestById).mockResolvedValue(null);

      // Act & Assert
      await expect(rejectRequest(REQUEST_ID, APPROVER)).resolves.toEqual({ kind: "not-found" });
    });
  });

  describe("getRequest", () => {
    it("should not query the database for an id that is not a UUID", async () => {
      // Act & Assert
      await expect(getRequest("123; DROP")).resolves.toBeNull();
      expect(findRequestById).not.toHaveBeenCalled();
    });

    it("should tolerate malformed stored JSON", async () => {
      // Arrange
      vi.mocked(findRequestById).mockResolvedValue(row({ previewCounts: "oops", deletedCounts: { records: { users: "2" } }, failures: [] }));

      // Act
      const view = await getRequest(REQUEST_ID);

      // Assert
      expect(view?.previewCounts).toEqual(counts());
      expect(view?.deletedCounts).toEqual(counts({ users: 2 }));
      expect(view?.blobFiles).toBeNull();
      expect(view?.failures).toEqual([]);
    });
  });

  describe("getRequestWithLiveCounts", () => {
    it("should include live counts for a pending request", async () => {
      // Act
      const result = await getRequestWithLiveCounts(REQUEST_ID);

      // Assert
      expect(result?.liveCounts).toEqual(counts({ artefacts: 2, users: 1 }));
    });

    it("should not count for a request that is no longer pending", async () => {
      // Arrange
      vi.mocked(findRequestById).mockResolvedValue(row({ status: "REJECTED" }));

      // Act
      const result = await getRequestWithLiveCounts(REQUEST_ID);

      // Assert
      expect(result?.liveCounts).toBeNull();
      expect(countCleanupMatches).not.toHaveBeenCalled();
    });

    it("should return null for an unknown request", async () => {
      // Arrange
      vi.mocked(findRequestById).mockResolvedValue(null);

      // Act & Assert
      await expect(getRequestWithLiveCounts(REQUEST_ID)).resolves.toBeNull();
    });
  });

  describe("listPending and listHistory", () => {
    it("should map pending requests and the latest 50 decided requests to views", async () => {
      // Arrange
      vi.mocked(findPendingRequests).mockResolvedValue([row()]);
      vi.mocked(findDecidedRequests).mockResolvedValue([row({ status: "REJECTED", decidedByEmail: APPROVER.email })]);

      // Act
      const pending = await listPending();
      const history = await listHistory();

      // Assert
      expect(pending).toEqual([expect.objectContaining({ id: REQUEST_ID, previewTotal: 3 })]);
      expect(history).toEqual([expect.objectContaining({ status: "REJECTED", decidedByEmail: APPROVER.email, deletedCounts: null })]);
      expect(findDecidedRequests).toHaveBeenCalledWith(50);
    });
  });
});
