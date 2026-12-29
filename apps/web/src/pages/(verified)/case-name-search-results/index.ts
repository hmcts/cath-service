import { searchByCaseName } from "@hmcts/subscriptions";
import { createCaseSearchResultsHandlers } from "../case-search-results-shared.js";

export const { GET, POST } = createCaseSearchResultsHandlers({
  searchType: "CASE_NAME",
  searchPage: "/case-name-search",
  queryParam: "search",
  termSessionKey: "caseNameSearch",
  minTermLength: 3,
  search: searchByCaseName
});
