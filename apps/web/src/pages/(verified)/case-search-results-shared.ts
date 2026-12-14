import { blockUserAccess, buildVerifiedUserNavigation, requireAuth } from "@hmcts/auth";
import { savePendingCaseSubscriptions } from "@hmcts/subscriptions";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./case-name-search-results/cy.js";
import { en } from "./case-name-search-results/en.js";

const COMPOSITE_DELIMITER = "|||";
const TEMPLATE = "case-name-search-results/index";

export function createCaseSearchResultsHandlers(config: CaseSearchResultsConfig): { GET: RequestHandler[]; POST: RequestHandler[] } {
  const { searchType, searchPage, queryParam, termSessionKey, minTermLength, search } = config;

  const setNavigation = (req: Request, res: Response, locale: string) => {
    if (!res.locals.navigation) {
      res.locals.navigation = {};
    }
    res.locals.navigation.verifiedItems = buildVerifiedUserNavigation(req.path, locale);
  };

  const getSessionResults = (req: Request) => {
    const emailSubscriptions = req.session.emailSubscriptions;
    return emailSubscriptions?.searchSource === searchPage ? emailSubscriptions.caseSearchResults : undefined;
  };

  const loadResultsFromQuery = async (req: Request) => {
    const raw = req.query[queryParam];
    const term = typeof raw === "string" ? raw.trim() : "";
    if (term.length < minTermLength) {
      return;
    }

    const emailSubscriptions = req.session.emailSubscriptions;
    if (emailSubscriptions?.searchSource === searchPage && emailSubscriptions[termSessionKey] === term && emailSubscriptions.caseSearchResults) {
      return;
    }

    const results = await search(term);
    if (!req.session.emailSubscriptions) {
      req.session.emailSubscriptions = {};
    }
    req.session.emailSubscriptions[termSessionKey] = term;
    req.session.emailSubscriptions.caseSearchResults = results;
    req.session.emailSubscriptions.searchSource = searchPage;
  };

  const getHandler = async (req: Request, res: Response) => {
    const locale = res.locals.locale || "en";
    const t = locale === "cy" ? cy : en;

    await loadResultsFromQuery(req);
    const results = getSessionResults(req);

    if (!results || results.length === 0) {
      return res.redirect(searchPage);
    }

    const sortedResults = [...results].sort((a, b) => (a.caseName ?? "").localeCompare(b.caseName ?? ""));

    setNavigation(req, res, locale);
    res.render(TEMPLATE, { ...t, results: sortedResults, searchSource: searchPage });
  };

  const postHandler = async (req: Request, res: Response) => {
    const locale = res.locals.locale || "en";
    const t = locale === "cy" ? cy : en;

    const rawSelected = req.body.selectedCase as string | string[] | undefined;

    if (!rawSelected || (Array.isArray(rawSelected) && rawSelected.length === 0)) {
      setNavigation(req, res, locale);

      return res.render(TEMPLATE, {
        ...t,
        results: getSessionResults(req) || [],
        searchSource: searchPage,
        errors: {
          titleText: t.errorSummaryTitle,
          errorList: [{ text: t.errorNoSelection, href: "#selectedCase-1" }]
        }
      });
    }

    const selectedCases = Array.isArray(rawSelected) ? rawSelected : [rawSelected];

    const pendingCaseSubscriptions = selectedCases.map((value) => {
      const [caseName, caseNumber] = value.split(COMPOSITE_DELIMITER);
      const searchValue = searchType === "CASE_NUMBER" ? caseNumber || caseName : caseName;
      return {
        caseName: caseName || "",
        caseNumber: caseNumber || null,
        searchType,
        searchValue
      };
    });

    if (!req.session.emailSubscriptions) {
      req.session.emailSubscriptions = {};
    }

    const existingPending = req.session.emailSubscriptions.pendingCaseSubscriptions || [];
    const existingConfirmed = req.session.emailSubscriptions.confirmedCaseSubscriptions || [];
    const allExisting = [...existingConfirmed, ...existingPending];
    if (allExisting.length > 0) {
      req.session.emailSubscriptions.confirmedCaseSubscriptions = allExisting;
    }

    req.session.emailSubscriptions.pendingCaseSubscriptions = pendingCaseSubscriptions;

    delete req.session.emailSubscriptions.pendingSubscriptions;
    delete req.session.emailSubscriptions.confirmedLocations;

    if (req.user?.id) {
      await savePendingCaseSubscriptions(req.app.locals.redisClient, req.user.id, pendingCaseSubscriptions);
    }

    return res.redirect("/pending-subscriptions");
  };

  return {
    GET: [requireAuth(), blockUserAccess(), noStore(), getHandler],
    POST: [requireAuth(), blockUserAccess(), noStore(), postHandler]
  };
}

type CaseSearchResultsConfig = {
  searchType: "CASE_NAME" | "CASE_NUMBER";
  searchPage: "/case-name-search" | "/case-reference-number-search";
  queryParam: string;
  termSessionKey: "caseNameSearch" | "caseReferenceSearch";
  minTermLength: number;
  search: (term: string) => Promise<Array<{ caseNumber: string | null; caseName: string | null }>>;
};
