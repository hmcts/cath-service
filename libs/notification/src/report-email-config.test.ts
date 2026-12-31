import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getPiTeamRecipient } from "./report-email-config.js";

const ENV_KEY = "PI_TEAM_EMAIL";

describe("getPiTeamRecipient", () => {
  const originalValue = process.env[ENV_KEY];

  beforeEach(() => {
    delete process.env[ENV_KEY];
  });

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = originalValue;
    }
  });

  it("should throw when PI_TEAM_EMAIL is not set", () => {
    // Act & Assert
    expect(() => getPiTeamRecipient()).toThrow("PI_TEAM_EMAIL environment variable is not set");
  });

  it.each(["clerk@justice.gov.uk", "a@b.c", "user.name+tag@example.com", "first.last@sub.example.co.uk"])("should return %j", (email) => {
    // Arrange
    process.env[ENV_KEY] = email;

    // Act
    const recipient = getPiTeamRecipient();

    // Assert
    expect(recipient).toBe(email);
  });

  it.each(["a@b..c", "a@.b.c", "a@b.c."])("should reject %j, which has an empty domain label", (email) => {
    // Arrange
    process.env[ENV_KEY] = email;

    // Act & Assert
    expect(() => getPiTeamRecipient()).toThrow("PI_TEAM_EMAIL is not a valid email address");
  });

  it.each([
    "clerk@justice",
    "a@.b",
    "a@b.",
    "a@.",
    "@b.c",
    "a@",
    "a@@b.c",
    "a@b@c.d",
    "clerk @justice.gov.uk",
    "clerk@justice.gov.uk ",
    "a@b.c\n",
    "clerk.justice.gov.uk"
  ])("should reject %j", (email) => {
    // Arrange
    process.env[ENV_KEY] = email;

    // Act & Assert
    expect(() => getPiTeamRecipient()).toThrow("PI_TEAM_EMAIL is not a valid email address");
  });

  it("should reject a long run of dots without backtracking", () => {
    // Arrange
    process.env[ENV_KEY] = `a@${".".repeat(50_000)}@`;
    const start = performance.now();

    // Act & Assert
    expect(() => getPiTeamRecipient()).toThrow("PI_TEAM_EMAIL is not a valid email address");
    expect(performance.now() - start).toBeLessThan(500);
  });
});
