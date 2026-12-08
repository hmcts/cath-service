import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { cy } from "../locales/cy.js";
import { en } from "../locales/en.js";
import { buildFailureCsv, toFailureRow } from "./failure-csv.js";

const USER_FAILURE = { recordType: "USER", sourceId: "user-1", parentSourceId: null, reason: "UNMAPPED_ROLE", detail: "role INTERNAL_SUPER_ADMIN_CTSC" };
const SUBSCRIPTION_FAILURE = { recordType: "SUBSCRIPTION", sourceId: "LOCATION_ID:9999", parentSourceId: "user-2", reason: "LOCATION_NOT_FOUND", detail: null };
const LIST_TYPE_FAILURE = { recordType: "LIST_TYPE", sourceId: "FOO_LIST", parentSourceId: "user-2", reason: "LIST_TYPE_NOT_FOUND", detail: null };

describe("toFailureRow", () => {
  it("should show the OG user ID and reason of a user failure", () => {
    expect(toFailureRow(USER_FAILURE, en)).toEqual({
      ogUserId: "user-1",
      recordType: "User",
      searchType: "",
      searchValue: "",
      reason: en.failureReasons.UNMAPPED_ROLE,
      detail: "role INTERNAL_SUPER_ADMIN_CTSC"
    });
  });

  it("should split a subscription failure into its search type and value under the parent user", () => {
    expect(toFailureRow(SUBSCRIPTION_FAILURE, en)).toEqual(
      expect.objectContaining({ ogUserId: "user-2", recordType: "Subscription", searchType: "LOCATION_ID", searchValue: "9999" })
    );
  });

  it("should keep a colon inside a search value", () => {
    expect(toFailureRow({ ...SUBSCRIPTION_FAILURE, sourceId: "CASE_NAME:R v Smith: appeal" }, en).searchValue).toBe("R v Smith: appeal");
  });

  it("should show the list type name as the value of a list type failure", () => {
    expect(toFailureRow(LIST_TYPE_FAILURE, en)).toEqual(expect.objectContaining({ ogUserId: "user-2", searchType: "", searchValue: "FOO_LIST" }));
  });

  it("should fall back to the code for an unknown reason", () => {
    expect(toFailureRow({ ...USER_FAILURE, reason: "SOMETHING_NEW" }, en).reason).toBe("SOMETHING_NEW");
  });
});

describe("buildFailureCsv", () => {
  it("should write English headings and one row per failure, with no email or name column", () => {
    // Act
    const csv = buildFailureCsv([USER_FAILURE, SUBSCRIPTION_FAILURE], en);
    const parsed = Papa.parse<string[]>(csv);

    // Assert
    expect(parsed.data[0]).toEqual(["OG CaTH user ID", "Record type", "Search type", "Search value", "Reason", "Detail"]);
    expect(parsed.data[2]).toEqual(["user-2", "Subscription", "LOCATION_ID", "9999", en.failureReasons.LOCATION_NOT_FOUND, ""]);
    expect(parsed.data).toHaveLength(3);
  });

  it("should write Welsh headings and reasons for the Welsh locale", () => {
    // Act
    const parsed = Papa.parse<string[]>(buildFailureCsv([USER_FAILURE], cy));

    // Assert
    expect(parsed.data[0][0]).toBe(cy.csvHeadings.ogUserId);
    expect(parsed.data[1][4]).toBe(cy.failureReasons.UNMAPPED_ROLE);
  });

  it("should escape values that a spreadsheet would run as a formula", () => {
    // Act
    const csv = buildFailureCsv([{ ...SUBSCRIPTION_FAILURE, sourceId: 'CASE_NAME:=HYPERLINK("http://evil")' }], en);

    // Assert
    expect(csv).toContain("'=HYPERLINK");
  });

  it("should write only the headings when there are no failures", () => {
    const parsed = Papa.parse<string[]>(buildFailureCsv([], en), { skipEmptyLines: true });

    expect(parsed.data).toEqual([["OG CaTH user ID", "Record type", "Search type", "Search value", "Reason", "Detail"]]);
  });
});
