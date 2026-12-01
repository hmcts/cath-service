import { searchByCaseNumber } from "@hmcts/subscriptions";
import { createCaseSearchResultsHandlers } from "../case-search-results-shared.js";

export const { GET, POST } = createCaseSearchResultsHandlers({
  searchType: "CASE_NUMBER",
  searchPage: "/case-reference-number-search",
  queryParam: "search-input",
  termSessionKey: "caseReferenceSearch",
  minTermLength: 1,
  search: searchByCaseNumber
});
