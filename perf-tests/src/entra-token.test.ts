import { describe, expect, it } from "vitest";
import { entraTokenUrl, publisherScope } from "./entra-token.js";

describe("entraTokenUrl", () => {
  it("should build the tenant's v2 token endpoint", () => {
    // Act
    const url = entraTokenUrl("tenant-id");

    // Assert
    expect(url).toBe("https://login.microsoftonline.com/tenant-id/oauth2/v2.0/token");
  });
});

describe("publisherScope", () => {
  it("should request the client's own app registration as the scope", () => {
    // Act
    const scope = publisherScope("client-id");

    // Assert
    expect(scope).toBe("client-id/.default");
  });
});
