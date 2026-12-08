import { describe, expect, it } from "vitest";
import { countSource, findSourceUser } from "./source-selection.js";

const USERS = [
  {
    userId: "7F1D6C1E-0000-4000-8000-000000000001",
    provenanceUserId: "a",
    email: "Person@Example.com",
    subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1" }]
  },
  { userId: "7f1d6c1e-0000-4000-8000-000000000002", provenanceUserId: "b", email: "shared@example.com", subscriptions: null },
  { userId: "7f1d6c1e-0000-4000-8000-000000000003", provenanceUserId: "c", email: "SHARED@example.com" }
];

describe("countSource", () => {
  it("should count users and their subscriptions, treating missing subscriptions as none", () => {
    expect(countSource(USERS)).toEqual({ users: 3, subscriptions: 1 });
  });

  it("should count an empty selection as zero", () => {
    expect(countSource([])).toEqual({ users: 0, subscriptions: 0 });
  });
});

describe("findSourceUser", () => {
  it("should find a user by email ignoring case and surrounding spaces", () => {
    expect(findSourceUser(USERS, "  person@example.COM ")).toEqual({ kind: "found", user: USERS[0] });
  });

  it("should find a user by user ID ignoring case", () => {
    expect(findSourceUser(USERS, "7f1d6c1e-0000-4000-8000-000000000001")).toEqual({ kind: "found", user: USERS[0] });
  });

  it("should report no match", () => {
    expect(findSourceUser(USERS, "nobody@example.com")).toEqual({ kind: "not-found" });
    expect(findSourceUser(USERS, "7f1d6c1e-0000-4000-8000-000000000009")).toEqual({ kind: "not-found" });
  });

  it("should report an email shared by several users as ambiguous", () => {
    expect(findSourceUser(USERS, "shared@example.com")).toEqual({ kind: "ambiguous" });
  });
});
