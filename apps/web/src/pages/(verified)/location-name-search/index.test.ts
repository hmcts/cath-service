import { getLocationsGroupedByLetter, type Location } from "@hmcts/location";
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  buildVerifiedUserNavigation: vi.fn(() => []),
  requireAuth: vi.fn(() => (_req: any, _res: any, next: any) => next()),
  blockUserAccess: vi.fn(() => (_req: any, _res: any, next: any) => next())
}));

vi.mock("@hmcts/location", () => ({
  buildJurisdictionItems: vi.fn(() => []),
  buildRegionItems: vi.fn(() => []),
  buildSubJurisdictionItemsByJurisdiction: vi.fn(() => ({})),
  getAllJurisdictions: vi.fn(() => []),
  getAllRegions: vi.fn(() => []),
  getAllSubJurisdictions: vi.fn(() => []),
  getLocationsGroupedByLetter: vi.fn(() => ({ A: [] })),
  getSubJurisdictionsForJurisdiction: vi.fn(() => [])
}));

describe("location-name-search", () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;

  beforeEach(() => {
    mockReq = {
      query: {},
      body: {},
      session: {
        save: vi.fn((callback: (err: Error | null) => void) => callback(null))
      } as any,
      path: "/location-name-search"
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
    it("should render page with default filters", async () => {
      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalledWith("location-name-search/index", expect.any(Object));
    });

    it("should handle jurisdiction filter", async () => {
      mockReq.query = { jurisdiction: "1" };

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalled();
    });

    it("should handle region filter", async () => {
      mockReq.query = { region: "2" };

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalled();
    });

    it("should handle multiple filters", async () => {
      mockReq.query = { jurisdiction: "1", region: "2", subJurisdiction: "3" };

      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockRes.render).toHaveBeenCalled();
    });

    it("should pass locations grouped by letter in order and no table rows", async () => {
      // Arrange
      const abbey: Location = { locationId: 1, name: "Abbey Court", welshName: "Llys Abbey", regions: [], subJurisdictions: [] };
      const ashford: Location = { locationId: 2, name: "Ashford Court", welshName: "Llys Ashford", regions: [], subJurisdictions: [] };
      const bristol: Location = { locationId: 3, name: "Bristol Court", welshName: "Llys Bryste", regions: [], subJurisdictions: [] };
      vi.mocked(getLocationsGroupedByLetter).mockResolvedValueOnce({ A: [abbey, ashford], B: [bristol] });

      // Act
      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      const renderData = vi.mocked(mockRes.render!).mock.calls[0][1] as Record<string, unknown>;
      expect(renderData.locationGroups).toEqual([
        { letter: "A", locations: [abbey, ashford] },
        { letter: "B", locations: [bristol] }
      ]);
      expect(renderData).not.toHaveProperty("tableRows");
    });

    it("should pass an empty locationGroups array when no locations match", async () => {
      // Arrange
      vi.mocked(getLocationsGroupedByLetter).mockResolvedValueOnce({});

      // Act
      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      const renderData = vi.mocked(mockRes.render!).mock.calls[0][1] as Record<string, unknown>;
      expect(renderData.locationGroups).toEqual([]);
    });

    it("should request Welsh grouping when the locale is cy", async () => {
      // Arrange
      mockRes.locals = { locale: "cy" };

      // Act
      await GET[GET.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      // Assert
      expect(getLocationsGroupedByLetter).toHaveBeenCalledWith("cy", expect.any(Object));
    });
  });

  describe("POST", () => {
    it("should handle single location selection", async () => {
      mockReq.body = { locationIds: "123" };
      mockReq.session = {
        save: vi.fn((callback: (err: Error | null) => void) => callback(null))
      } as any;

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session.emailSubscriptions?.pendingSubscriptions).toEqual(["123"]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should handle multiple location selections", async () => {
      mockReq.body = { locationIds: ["123", "456"] };
      mockReq.session = {
        save: vi.fn((callback: (err: Error | null) => void) => callback(null))
      } as any;

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session.emailSubscriptions?.pendingSubscriptions).toEqual(["123", "456"]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should handle no selection", async () => {
      mockReq.body = {};
      mockReq.session = {
        save: vi.fn((callback: (err: Error | null) => void) => callback(null))
      } as any;

      await POST[POST.length - 1](mockReq as Request, mockRes as Response, vi.fn());

      expect(mockReq.session.emailSubscriptions?.pendingSubscriptions).toEqual([]);
      expect(mockRes.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });
  });
});

describe("location-name-search characterisation", () => {
  let req: Request;
  let res: Response;

  beforeEach(async () => {
    vi.clearAllMocks();
    const location = await import("@hmcts/location");
    vi.mocked(location.getAllJurisdictions).mockResolvedValue([
      { jurisdictionId: 1, name: "Civil", welshName: "Sifil" },
      { jurisdictionId: 2, name: "Family", welshName: "Teulu" }
    ] as never);
    vi.mocked(location.getAllRegions).mockResolvedValue([{ regionId: 5, name: "London", welshName: "Llundain" }] as never);
    vi.mocked(location.getAllSubJurisdictions).mockResolvedValue([
      { subJurisdictionId: 10, name: "Civil Court", welshName: "Llys Sifil", jurisdictionId: 1 },
      { subJurisdictionId: 20, name: "Family Court", welshName: "Llys Teulu", jurisdictionId: 2 }
    ] as never);
    vi.mocked(location.getSubJurisdictionsForJurisdiction).mockImplementation((async (id: number) => (id === 1 ? [10, 11] : [20])) as never);
    vi.mocked(location.getLocationsGroupedByLetter).mockResolvedValue({ A: [] } as never);
    res = { render: vi.fn(), redirect: vi.fn(), locals: {} } as unknown as Response;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function buildRequest(query: Record<string, unknown>) {
    return { query, body: {}, session: {}, path: "/location-name-search" } as unknown as Request;
  }

  function renderData() {
    return vi.mocked(res.render).mock.calls[0][1] as Record<string, unknown>;
  }

  it("should parse filters, show Welsh display names with id fallbacks and build every remove URL", async () => {
    // Arrange
    req = buildRequest({ jurisdiction: ["1", "abc", "2"], subJurisdiction: ["10", "20", "99"], region: ["5", "7"] });
    res.locals.locale = "cy";
    res.locals.navigation = { existing: true };

    // Act
    await GET[GET.length - 1](req, res, vi.fn());

    // Assert
    const { getLocationsGroupedByLetter: grouped, getSubJurisdictionsForJurisdiction } = await import("@hmcts/location");
    expect(getSubJurisdictionsForJurisdiction).not.toHaveBeenCalled();
    expect(grouped).toHaveBeenCalledWith("cy", { regions: [5, 7], subJurisdictions: [10, 20, 99] });
    expect(res.locals.navigation).toEqual({ existing: true, verifiedItems: [] });
    expect(renderData()).toMatchObject({
      locale: "cy",
      selectedJurisdictions: [1, 2],
      selectedRegions: [5, 7],
      selectedSubJurisdictions: [10, 20, 99],
      selectedJurisdictionsDisplay: ["Sifil", "Teulu"],
      selectedRegionsDisplay: ["Llundain", "7"],
      selectedSubJurisdictionsDisplay: ["Llys Sifil", "Llys Teulu", "99"],
      jurisdictionRemoveUrls: [
        "/location-name-search?jurisdiction=2&subJurisdiction=20&subJurisdiction=99&region=5&region=7",
        "/location-name-search?jurisdiction=1&subJurisdiction=10&subJurisdiction=99&region=5&region=7"
      ],
      subJurisdictionRemoveUrls: [
        "/location-name-search?jurisdiction=1&jurisdiction=2&subJurisdiction=20&subJurisdiction=99&region=5&region=7",
        "/location-name-search?jurisdiction=1&jurisdiction=2&subJurisdiction=10&subJurisdiction=99&region=5&region=7",
        "/location-name-search?jurisdiction=1&jurisdiction=2&subJurisdiction=10&subJurisdiction=20&region=5&region=7"
      ],
      regionRemoveUrls: [
        "/location-name-search?jurisdiction=1&jurisdiction=2&subJurisdiction=10&subJurisdiction=20&subJurisdiction=99&region=7",
        "/location-name-search?jurisdiction=1&jurisdiction=2&subJurisdiction=10&subJurisdiction=20&subJurisdiction=99&region=5"
      ],
      availableLetters: ["A"],
      csrfToken: ""
    });
  });

  it("should expand selected jurisdictions into their sub-jurisdictions in order and give a bare URL when the last filter is removed", async () => {
    // Arrange
    req = buildRequest({ jurisdiction: "2" });
    (req as unknown as { csrfToken: () => string }).csrfToken = () => "token-1";

    // Act
    await GET[GET.length - 1](req, res, vi.fn());

    // Assert
    const { getLocationsGroupedByLetter: grouped } = await import("@hmcts/location");
    expect(grouped).toHaveBeenCalledWith("en", { regions: undefined, subJurisdictions: [20] });
    expect(renderData()).toMatchObject({
      selectedJurisdictions: [2],
      selectedJurisdictionsDisplay: ["Family"],
      jurisdictionRemoveUrls: ["/location-name-search"],
      csrfToken: "token-1"
    });
  });

  it("should ignore single non-numeric filter values", async () => {
    // Arrange
    req = buildRequest({ jurisdiction: "abc", region: "", subJurisdiction: "x" });

    // Act
    await GET[GET.length - 1](req, res, vi.fn());

    // Assert
    expect(renderData()).toMatchObject({ selectedJurisdictions: [], selectedRegions: [], selectedSubJurisdictions: [] });
  });

  describe("POST", () => {
    function buildPostRequest(locationIds: unknown, emailSubscriptions?: Record<string, unknown>, saveError: Error | null = null) {
      return {
        body: { locationIds },
        user: { id: "user123" },
        app: { locals: { redisClient: { name: "redis" } } },
        session: { emailSubscriptions, save: vi.fn((callback: (err: Error | null) => void) => callback(saveError)) }
      } as unknown as Request;
    }

    it("should merge confirmed, pending and selected ids in that order and persist them for the user", async () => {
      // Arrange
      const subscriptions = await import("@hmcts/subscriptions");
      vi.spyOn(subscriptions, "savePendingSubscriptions").mockResolvedValue(undefined as never);
      req = buildPostRequest(["3", "1"], { pendingSubscriptions: ["2", "1"], confirmedLocations: ["1"] });

      // Act
      await POST[POST.length - 1](req, res, vi.fn());

      // Assert
      expect(req.session.emailSubscriptions?.pendingSubscriptions).toEqual(["1", "2", "3"]);
      expect(subscriptions.savePendingSubscriptions).toHaveBeenCalledWith({ name: "redis" }, "user123", ["1", "2", "3"]);
      expect(res.redirect).toHaveBeenCalledWith("/pending-subscriptions");
    });

    it("should still redirect to pending subscriptions when persisting to redis fails", async () => {
      // Arrange
      const subscriptions = await import("@hmcts/subscriptions");
      vi.spyOn(subscriptions, "savePendingSubscriptions").mockRejectedValue(new Error("redis down"));
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      req = buildPostRequest("4");

      // Act
      await POST[POST.length - 1](req, res, vi.fn());

      // Assert
      expect(req.session.emailSubscriptions?.pendingSubscriptions).toEqual(["4"]);
      expect(consoleError).toHaveBeenCalledWith("Failed to persist pending subscriptions to Redis:", expect.any(Error));
      expect(res.redirect).toHaveBeenCalledWith("/pending-subscriptions");
      consoleError.mockRestore();
    });

    it("should redirect back to the search when the session cannot be saved", async () => {
      // Arrange
      const subscriptions = await import("@hmcts/subscriptions");
      vi.spyOn(subscriptions, "savePendingSubscriptions").mockResolvedValue(undefined as never);
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      req = buildPostRequest(undefined, undefined, new Error("store down"));

      // Act
      await POST[POST.length - 1](req, res, vi.fn());

      // Assert
      expect(req.session.emailSubscriptions?.pendingSubscriptions).toEqual([]);
      expect(res.redirect).toHaveBeenCalledWith("/location-name-search");
      consoleError.mockRestore();
    });
  });
});
