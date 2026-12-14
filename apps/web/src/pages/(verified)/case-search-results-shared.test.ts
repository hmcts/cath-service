import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCaseSearchResultsHandlers } from "./case-search-results-shared.js";

vi.mock("@hmcts/auth", () => ({
  buildVerifiedUserNavigation: vi.fn(() => []),
  requireAuth: vi.fn(() => (_req: any, _res: any, next: any) => next()),
  blockUserAccess: vi.fn(() => (_req: any, _res: any, next: any) => next())
}));

vi.mock("@hmcts/subscriptions", () => ({
  savePendingCaseSubscriptions: vi.fn()
}));

import { savePendingCaseSubscriptions } from "@hmcts/subscriptions";

const search = vi.fn();

const nameResults = createCaseSearchResultsHandlers({
  searchType: "CASE_NAME",
  searchPage: "/case-name-search",
  queryParam: "search",
  termSessionKey: "caseNameSearch",
  minTermLength: 3,
  search
});

const numberResults = createCaseSearchResultsHandlers({
  searchType: "CASE_NUMBER",
  searchPage: "/case-reference-number-search",
  queryParam: "search-input",
  termSessionKey: "caseReferenceSearch",
  minTermLength: 1,
  search
});

const nameGet = nameResults.GET[nameResults.GET.length - 1];
const namePost = nameResults.POST[nameResults.POST.length - 1];
const numberGet = numberResults.GET[numberResults.GET.length - 1];
const numberPost = numberResults.POST[numberResults.POST.length - 1];

describe("case search results", () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;

  const mockResults = [
    { caseNumber: "AB-456", caseName: "Brown v Crown" },
    { caseNumber: "AB-123", caseName: "Adams v Jones" },
    { caseNumber: "AB-789", caseName: "Smith v Crown" }
  ];

  beforeEach(() => {
    mockReq = {
      body: {},
      query: {},
      path: "/case-name-search-results",
      user: { id: "user-123" } as any,
      app: { locals: { redisClient: {} } } as any,
      session: {
        emailSubscriptions: {
          caseSearchResults: mockResults,
          searchSource: "/case-name-search"
        }
      } as any
    };
    mockRes = {
      render: vi.fn(),
      redirect: vi.fn(),
      locals: {}
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("GET", () => {
    it("should render session results sorted alphabetically by case name", async () => {
      // Act
      await nameGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(search).not.toHaveBeenCalled();
      expect(mockRes.render).toHaveBeenCalledWith(
        "case-name-search-results/index",
        expect.objectContaining({
          heading: "Subscription case search results",
          searchSource: "/case-name-search",
          results: [
            { caseNumber: "AB-123", caseName: "Adams v Jones" },
            { caseNumber: "AB-456", caseName: "Brown v Crown" },
            { caseNumber: "AB-789", caseName: "Smith v Crown" }
          ]
        })
      );
    });

    it("should search by the search query parameter when it differs from the session search", async () => {
      // Arrange
      mockReq.query = { search: " Jones " };
      mockReq.session = { emailSubscriptions: {} } as any;
      search.mockResolvedValue([{ caseNumber: "AB-1", caseName: "Smith v Jones" }]);

      // Act
      await nameGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(search).toHaveBeenCalledWith("Jones");
      expect(mockReq.session?.emailSubscriptions?.caseNameSearch).toBe("Jones");
      expect(mockReq.session?.emailSubscriptions?.searchSource).toBe("/case-name-search");
      expect(mockRes.render).toHaveBeenCalledWith(
        "case-name-search-results/index",
        expect.objectContaining({ results: [{ caseNumber: "AB-1", caseName: "Smith v Jones" }] })
      );
    });

    it("should reuse session results when the query parameter matches the session search", async () => {
      // Arrange
      mockReq.query = { search: "Crown" };
      mockReq.session = {
        emailSubscriptions: { caseNameSearch: "Crown", caseSearchResults: mockResults, searchSource: "/case-name-search" }
      } as any;

      // Act
      await nameGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(search).not.toHaveBeenCalled();
      expect(mockRes.render).toHaveBeenCalled();
    });

    it("should search by the search-input query parameter for case reference results", async () => {
      // Arrange
      mockReq.query = { "search-input": "AB-123" };
      mockReq.session = { emailSubscriptions: {} } as any;
      search.mockResolvedValue([{ caseNumber: "AB-123", caseName: "Adams v Jones" }]);

      // Act
      await numberGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(search).toHaveBeenCalledWith("AB-123");
      expect(mockReq.session?.emailSubscriptions?.caseReferenceSearch).toBe("AB-123");
      expect(mockRes.render).toHaveBeenCalledWith("case-name-search-results/index", expect.objectContaining({ searchSource: "/case-reference-number-search" }));
    });

    it("should ignore a case name query shorter than three characters", async () => {
      // Arrange
      mockReq.query = { search: "ab" };
      mockReq.session = { emailSubscriptions: {} } as any;

      // Act
      await nameGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(search).not.toHaveBeenCalled();
      expect(mockRes.redirect).toHaveBeenCalledWith("/case-name-search");
    });

    it("should redirect to the search page when the session results came from the other search", async () => {
      // Act
      await numberGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockRes.redirect).toHaveBeenCalledWith("/case-reference-number-search");
    });

    it("should redirect to the search page when there are no results", async () => {
      // Arrange
      mockReq.session = { emailSubscriptions: {} } as any;

      // Act
      await nameGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockRes.redirect).toHaveBeenCalledWith("/case-name-search");
    });

    it("should render Welsh content when locale is cy", async () => {
      // Arrange
      mockRes.locals = { locale: "cy" };

      // Act
      await nameGet(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockRes.render).toHaveBeenCalledWith(
        "case-name-search-results/index",
        expect.objectContaining({ heading: "Canlyniadau'r chwiliad yn ôl tanysgrifiad i restr achosion" })
      );
    });
  });

  describe("POST", () => {
    it("should re-render with error when no case selected", async () => {
      // Act
      await namePost(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockRes.render).toHaveBeenCalledWith(
        "case-name-search-results/index",
        expect.objectContaining({
          results: mockResults,
          errors: expect.objectContaining({
            errorList: expect.arrayContaining([expect.objectContaining({ text: "Select a case" })])
          })
        })
      );
    });

    it("should store pendingCaseSubscriptions with CASE_NAME type and redirect for case name results", async () => {
      // Arrange
      mockReq.body = { selectedCase: "Smith v Jones|||AB-123" };

      // Act
      await namePost(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockReq.session?.emailSubscriptions?.pendingCaseSubscriptions).toEqual([
        { caseName: "Smith v Jones", caseNumber: "AB-123", searchType: "CASE_NAME", searchValue: "Smith v Jones" }
      ]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should store pendingCaseSubscriptions with CASE_NUMBER type for case reference results", async () => {
      // Arrange
      mockReq.session = {
        emailSubscriptions: { caseSearchResults: mockResults, searchSource: "/case-reference-number-search" }
      } as any;
      mockReq.body = { selectedCase: "Smith v Jones|||AB-123" };

      // Act
      await numberPost(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockReq.session?.emailSubscriptions?.pendingCaseSubscriptions).toEqual([
        { caseName: "Smith v Jones", caseNumber: "AB-123", searchType: "CASE_NUMBER", searchValue: "AB-123" }
      ]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should save pendingCaseSubscriptions to Redis after storing in session", async () => {
      // Arrange
      mockReq.body = { selectedCase: "Smith v Jones|||AB-123" };
      vi.mocked(savePendingCaseSubscriptions).mockResolvedValue(undefined);

      // Act
      await namePost(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(savePendingCaseSubscriptions).toHaveBeenCalledWith(
        mockReq.app?.locals.redisClient,
        "user-123",
        expect.arrayContaining([expect.objectContaining({ caseName: "Smith v Jones", caseNumber: "AB-123" })])
      );
    });

    it("should merge existing confirmed and pending case subscriptions when adding a new case", async () => {
      // Arrange
      const confirmedCase = { caseName: "Adams v Jones", caseNumber: "AB-000", searchType: "CASE_NAME" as const, searchValue: "Adams v Jones" };
      const pendingCase = { caseName: "Smith v Jones", caseNumber: "AB-111", searchType: "CASE_NUMBER" as const, searchValue: "AB-111" };
      mockReq.session = {
        emailSubscriptions: {
          caseSearchResults: mockResults,
          searchSource: "/case-name-search",
          confirmedCaseSubscriptions: [confirmedCase],
          pendingCaseSubscriptions: [pendingCase]
        }
      } as any;
      mockReq.body = { selectedCase: "Brown v Crown|||AB-456" };

      // Act
      await namePost(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockReq.session?.emailSubscriptions?.confirmedCaseSubscriptions).toEqual([confirmedCase, pendingCase]);
      expect(mockReq.session?.emailSubscriptions?.pendingCaseSubscriptions).toEqual([
        { caseName: "Brown v Crown", caseNumber: "AB-456", searchType: "CASE_NAME", searchValue: "Brown v Crown" }
      ]);
    });

    it("should store multiple pendingCaseSubscriptions when multiple cases selected", async () => {
      // Arrange
      mockReq.body = { selectedCase: ["Adams v Jones|||AB-123", "Brown v Crown|||AB-456"] };

      // Act
      await namePost(mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(mockReq.session?.emailSubscriptions?.pendingCaseSubscriptions).toEqual([
        { caseName: "Adams v Jones", caseNumber: "AB-123", searchType: "CASE_NAME", searchValue: "Adams v Jones" },
        { caseName: "Brown v Crown", caseNumber: "AB-456", searchType: "CASE_NAME", searchValue: "Brown v Crown" }
      ]);
    });
  });
});
