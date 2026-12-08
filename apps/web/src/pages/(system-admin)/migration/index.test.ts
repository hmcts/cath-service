import { isTestDataCleanupEnabled } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET } from "./index.js";

vi.mock("@hmcts/system-admin-pages", () => ({
  isTestDataCleanupEnabled: vi.fn()
}));

describe("migration page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isTestDataCleanupEnabled).mockReturnValue(true);
    req = { query: {} };
    res = { render: vi.fn(), locals: { locale: "en" } };
  });

  it("should require the system admin role before the handler", () => {
    // Assert
    expect(GET).toHaveLength(2);
  });

  it("should render the English content with the connection check, locations, users and test data clean-up tiles", async () => {
    // Arrange
    const handler = GET[GET.length - 1];

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(
      "migration/index",
      expect.objectContaining({
        title: en.title,
        lngParam: "",
        tiles: [
          expect.objectContaining({ title: en.tiles[0].title, href: "/migration-connection-check" }),
          expect.objectContaining({ title: "Locations", href: "/migration-locations" }),
          expect.objectContaining({ title: "Users (including subscriptions)", href: "/migration-users" }),
          expect.objectContaining({ title: en.tiles[3].title, href: "/test-data-cleanup" })
        ]
      })
    );
  });

  it("should hide the test data clean-up tile when the clean-up screen is not enabled", async () => {
    // Arrange
    vi.mocked(isTestDataCleanupEnabled).mockReturnValue(false);
    const handler = GET[GET.length - 1];

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(
      "migration/index",
      expect.objectContaining({
        tiles: [
          expect.objectContaining({ href: "/migration-connection-check" }),
          expect.objectContaining({ href: "/migration-locations" }),
          expect.objectContaining({ href: "/migration-users" })
        ]
      })
    );
  });

  it("should render Welsh content and keep the language on tile links", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    const handler = GET[GET.length - 1];

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(
      "migration/index",
      expect.objectContaining({
        title: cy.title,
        lngParam: "?lng=cy",
        tiles: [
          expect.objectContaining({ href: "/migration-connection-check?lng=cy" }),
          expect.objectContaining({ title: cy.tiles[1].title, href: "/migration-locations?lng=cy" }),
          expect.objectContaining({ title: cy.tiles[2].title, href: "/migration-users?lng=cy" }),
          expect.objectContaining({ href: "/test-data-cleanup?lng=cy" })
        ]
      })
    );
  });
});
