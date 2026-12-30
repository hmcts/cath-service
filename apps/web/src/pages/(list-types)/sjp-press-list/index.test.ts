import type { NextFunction, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    artefact: {
      findUnique: vi.fn()
    },
    listType: {
      findUnique: vi.fn()
    }
  }
}));
vi.mock("@hmcts/list-types-common", async () => {
  const actual = await vi.importActual("@hmcts/list-types-common");
  return {
    ...actual,
    calculatePagination: vi.fn(),
    determineListType: vi.fn(),
    extractPressCases: vi.fn()
  };
});
vi.mock("@hmcts/sjp-press-list", async () => {
  const actual = await vi.importActual("@hmcts/sjp-press-list");
  return {
    ...actual,
    validateSjpPressList: vi.fn()
  };
});
vi.mock("@hmcts/publication", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/publication")>()),
  getPublicationJson: vi.fn(),
  canAccessPublicationData: vi.fn().mockReturnValue(true),
  resolveListType: vi.fn().mockResolvedValue({ id: 1, name: "SJP_PRESS_LIST", provenance: "PI_AAD", isNonStrategic: false }),
  getArtefactById: vi.fn()
}));
vi.mock("@hmcts/azure-blob", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/azure-blob")>();
  return {
    ...actual,
    getBlobProperties: vi.fn()
  };
});

import { CONTAINER, getBlobProperties } from "@hmcts/azure-blob";
import { calculatePagination, determineListType, extractPressCases } from "@hmcts/list-types-common";
import { prisma } from "@hmcts/postgres-prisma";
import { canAccessPublicationData, getArtefactById, getPublicationJson } from "@hmcts/publication";
import { sjpPressListEn, validateSjpPressList } from "@hmcts/sjp-press-list";

describe("SJP Press List Controller", () => {
  const getHandler = GET[1];
  const postHandler = POST[1];

  const mockRequest = (overrides?: Partial<Request>) =>
    ({
      query: {},
      body: {},
      path: "/sjp-press-list",
      ...overrides
    }) as unknown as Request;

  const mockResponse = () => {
    const res = {} as Response;
    res.status = vi.fn().mockReturnValue(res);
    res.render = vi.fn().mockReturnValue(res);
    res.redirect = vi.fn().mockReturnValue(res);
    res.setHeader = vi.fn();
    res.locals = { locale: "en" };
    return res;
  };

  const mockJsonData = {
    document: {
      publicationDate: "2025-01-20T09:00:00.000Z",
      documentName: "SJP Press List",
      version: "1.0"
    },
    courtLists: [
      {
        courtHouse: {
          courtRoom: [
            {
              session: [
                {
                  sittings: [
                    {
                      hearing: [
                        {
                          case: [
                            {
                              caseNumber: "12345678",
                              defendant: {
                                individualDetails: {
                                  individualForenames: "John",
                                  individualSurname: "Doe",
                                  dateOfBirth: "1990-01-01",
                                  address: {
                                    line: ["123 Test Street"],
                                    postCode: "SW1A 1AA"
                                  }
                                }
                              },
                              prosecutionCaseReference: "REF123",
                              offence: [
                                {
                                  offenceTitle: "Speeding",
                                  offenceWording: "Exceeded speed limit"
                                }
                              ],
                              prosecutor: "CPS"
                            }
                          ]
                        }
                      ]
                    }
                  ]
                }
              ]
            }
          ]
        }
      }
    ]
  };

  const mockCases = [
    {
      caseId: "case-1",
      name: "John Doe",
      postcode: "SW1A",
      prosecutor: "CPS",
      dateOfBirth: new Date("1990-01-01"),
      rawDateOfBirth: "1990-01-01",
      age: 35,
      reference: "REF123",
      address: "123 Test St, London",
      offences: [{ offenceTitle: "Speeding", offenceWording: "Exceeded speed limit", reportingRestriction: false }]
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getBlobProperties).mockResolvedValue(null);
    vi.mocked(canAccessPublicationData).mockReturnValue(true);
  });

  describe("GET", () => {
    it("should render 400 error when artefactId is missing", async () => {
      const req = mockRequest({ query: {} });
      const res = mockResponse();

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.render).toHaveBeenCalledWith("errors/400", expect.objectContaining({ locale: "en" }));
    });

    it("should render 404 error when the artefact's list type is hidden", async () => {
      // Arrange
      const req = mockRequest({ query: { artefactId: "hidden-artefact" } });
      const res = mockResponse();
      vi.mocked(getArtefactById).mockResolvedValue(null);

      // Act
      await getHandler(req, res);

      // Assert
      expect(getArtefactById).toHaveBeenCalledWith("hidden-artefact");
      expect(res.status).toHaveBeenCalledWith(404);
      expect(getPublicationJson).not.toHaveBeenCalled();
    });

    it("should render 404 error when list is not found", async () => {
      const req = mockRequest({ query: { artefactId: "nonexistent" } });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue(null);

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404", expect.objectContaining({ locale: "en" }));
    });

    it("should render 403 error when user cannot access publication", async () => {
      const req = mockRequest({ query: { artefactId: "test-123" } });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL"
      } as never);
      vi.mocked(canAccessPublicationData).mockReturnValue(false);

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.render).toHaveBeenCalledWith(
        "errors/403",
        expect.objectContaining({ t: expect.objectContaining({ title: "Access Denied", defaultMessage: expect.any(String) }) })
      );
      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, max-age=0, no-cache, no-store, must-revalidate");
    });

    it("should render 404 error when list type is not press", async () => {
      const req = mockRequest({ query: { artefactId: "test-123" } });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL"
      } as never);
      vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
      vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
      vi.mocked(determineListType).mockReturnValue("public");

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404", expect.objectContaining({ locale: "en" }));
    });

    it("should render press list with cases and pagination", async () => {
      const req = mockRequest({
        query: { artefactId: "test-123", page: "2" }
      });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL_UPLOAD"
      } as never);
      vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
      vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
      vi.mocked(determineListType).mockReturnValue("press");
      vi.mocked(extractPressCases).mockReturnValue(mockCases);
      vi.mocked(calculatePagination).mockReturnValue({
        currentPage: 2,
        totalPages: 2,
        totalItems: 300,
        itemsPerPage: 1000,
        hasNext: false,
        hasPrevious: true,
        pageNumbers: [1, 2]
      });

      await getHandler(req, res);

      expect(res.render).toHaveBeenCalledWith(
        "sjp-press-list",
        expect.objectContaining({
          cases: [],
          pagination: expect.any(Object),
          filters: { postcodes: [], prosecutors: [] },
          errors: undefined,
          dataSource: "Manual Upload"
        })
      );
    });

    it("should render the new cases title when served on the new cases path", async () => {
      // Arrange
      const req = mockRequest({ query: { artefactId: "test-123" }, path: "/sjp-press-list-new-cases" });
      const res = mockResponse();
      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL_UPLOAD"
      } as never);
      vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
      vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
      vi.mocked(determineListType).mockReturnValue("press");
      vi.mocked(extractPressCases).mockReturnValue(mockCases);
      vi.mocked(calculatePagination).mockReturnValue({
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        itemsPerPage: 1000,
        hasNext: false,
        hasPrevious: false,
        pageNumbers: [1]
      });

      // Act
      await getHandler(req, res);

      // Assert
      expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ title: sjpPressListEn.SJP_DELTA_PRESS_LIST.title }));
    });

    it("should apply filters from query parameters", async () => {
      const req = mockRequest({
        query: {
          artefactId: "test-123",
          page: "1",
          postcode: "SW1A",
          prosecutor: "CPS"
        }
      });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL"
      } as never);
      vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
      vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
      vi.mocked(determineListType).mockReturnValue("press");
      vi.mocked(extractPressCases).mockReturnValue(mockCases);
      vi.mocked(calculatePagination).mockReturnValue({
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        itemsPerPage: 1000,
        hasNext: false,
        hasPrevious: false,
        pageNumbers: [1]
      });

      await getHandler(req, res);

      expect(res.render).toHaveBeenCalledWith(
        "sjp-press-list",
        expect.objectContaining({
          filters: { postcodes: ["SW1A"], prosecutors: ["CPS"] }
        })
      );
    });

    it("should pass showFilter=true to template when showFilter query param is set", async () => {
      const req = mockRequest({
        query: { artefactId: "test-123", showFilter: "true" }
      });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL"
      } as never);
      vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
      vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
      vi.mocked(determineListType).mockReturnValue("press");
      vi.mocked(extractPressCases).mockReturnValue(mockCases);
      vi.mocked(calculatePagination).mockReturnValue({
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        itemsPerPage: 1000,
        hasNext: false,
        hasPrevious: false,
        pageNumbers: [1]
      });

      await getHandler(req, res);

      expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ showFilter: true }));
    });

    describe("download a copy button", () => {
      const ARTEFACT_ID = "12345678-1234-1234-1234-123456789abc";

      beforeEach(() => {
        vi.mocked(prisma.artefact.findUnique).mockResolvedValue({
          artefactId: ARTEFACT_ID,
          locationId: "1",
          contentDate: new Date("2025-01-20"),
          provenance: "MANUAL_UPLOAD"
        } as never);
        vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
        vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
        vi.mocked(determineListType).mockReturnValue("press");
        vi.mocked(extractPressCases).mockReturnValue(mockCases);
      });

      it("should pass downloadDisclaimerUrl when the user is verified and a blob exists in the publications container", async () => {
        // Arrange
        vi.mocked(getBlobProperties).mockImplementation(async (blobName: string) => (blobName.endsWith(".pdf") ? { size: 1024 } : null));
        const req = mockRequest({ query: { artefactId: ARTEFACT_ID }, user: { role: "VERIFIED", provenance: "PI_AAD" } as never });
        const res = mockResponse();

        // Act
        await getHandler(req, res, vi.fn());

        // Assert
        expect(res.render).toHaveBeenCalledWith(
          "sjp-press-list",
          expect.objectContaining({ downloadDisclaimerUrl: `/list-download-disclaimer?artefactId=${ARTEFACT_ID}` })
        );
        expect(getBlobProperties).toHaveBeenCalledWith(`${ARTEFACT_ID}.pdf`, CONTAINER.PUBLICATIONS);
        expect(getBlobProperties).toHaveBeenCalledWith(`${ARTEFACT_ID}.xlsx`, CONTAINER.PUBLICATIONS);
      });

      it("should pass null downloadDisclaimerUrl and not query Blob Storage when the user is not verified", async () => {
        // Arrange
        vi.mocked(getBlobProperties).mockResolvedValue({ size: 1024 });
        const req = mockRequest({ query: { artefactId: ARTEFACT_ID }, user: { role: "SYSTEM_ADMIN" } as never });
        const res = mockResponse();

        // Act
        await getHandler(req, res, vi.fn());

        // Assert
        expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ downloadDisclaimerUrl: null }));
        expect(getBlobProperties).not.toHaveBeenCalled();
      });

      it("should still render the list with null downloadDisclaimerUrl when Blob Storage errors", async () => {
        // Arrange
        vi.mocked(getBlobProperties).mockRejectedValue(new Error("Blob Storage unavailable"));
        const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
        const req = mockRequest({ query: { artefactId: ARTEFACT_ID }, user: { role: "VERIFIED", provenance: "PI_AAD" } as never });
        const res = mockResponse();

        // Act
        await getHandler(req, res, vi.fn());

        // Assert
        expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ downloadDisclaimerUrl: null }));
        expect(res.status).not.toHaveBeenCalledWith(500);
        consoleErrorSpy.mockRestore();
      });
    });

    it("should use Welsh translations when locale is cy", async () => {
      const req = mockRequest({
        query: { artefactId: "test-123" }
      });
      const res = mockResponse();
      res.locals.locale = "cy";

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL"
      } as never);
      vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
      vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
      vi.mocked(determineListType).mockReturnValue("press");
      vi.mocked(extractPressCases).mockReturnValue(mockCases);
      vi.mocked(calculatePagination).mockReturnValue({
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        itemsPerPage: 1000,
        hasNext: false,
        hasPrevious: false,
        pageNumbers: [1]
      });

      await getHandler(req, res);

      expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ locale: "cy" }));
    });

    describe("date formatting", () => {
      const casesWithDates = [
        { ...mockCases[0], caseId: "case-1", dateOfBirth: new Date(1990, 0, 1), rawDateOfBirth: "01/01/1990" },
        { ...mockCases[0], caseId: "case-2", dateOfBirth: null, rawDateOfBirth: "unknown" }
      ];

      const renderForLocale = async (locale: string) => {
        const req = mockRequest({ query: { artefactId: "test-123" } });
        const res = mockResponse();
        res.locals.locale = locale;
        vi.mocked(getArtefactById).mockResolvedValue({
          artefactId: "test-123",
          locationId: "1",
          contentDate: new Date(2025, 0, 20),
          provenance: "MANUAL_UPLOAD"
        } as never);
        vi.mocked(getPublicationJson).mockResolvedValue({
          ...mockJsonData,
          document: { ...mockJsonData.document, publicationDate: "2025-02-03T12:00:00.000Z" }
        });
        vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
        vi.mocked(determineListType).mockReturnValue("press");
        vi.mocked(extractPressCases).mockReturnValue(casesWithDates);
        vi.mocked(calculatePagination).mockReturnValue({
          currentPage: 1,
          totalPages: 1,
          totalItems: 2,
          itemsPerPage: 1000,
          hasNext: false,
          hasPrevious: false,
          pageNumbers: [1]
        });

        await getHandler(req, res);

        return vi.mocked(res.render).mock.calls[0][1] as unknown as RenderedPressList;
      };

      it("should format the date of birth with English month names when locale is en", async () => {
        // Act
        const rendered = await renderForLocale("en");

        // Assert
        expect(rendered.cases[0].formattedDateOfBirth).toBe("1 January 1990");
      });

      it("should format the date of birth with Welsh month names when locale is cy", async () => {
        // Act
        const rendered = await renderForLocale("cy");

        // Assert
        expect(rendered.cases[0].formattedDateOfBirth).toBe("1 Ionawr 1990");
      });

      it("should set formattedDateOfBirth to null and keep the raw value when the date of birth can't be parsed", async () => {
        // Act
        const rendered = await renderForLocale("cy");

        // Assert
        expect(rendered.cases[1].formattedDateOfBirth).toBeNull();
        expect(rendered.cases[1].rawDateOfBirth).toBe("unknown");
      });

      it("should format the content and published dates with English month names when locale is en", async () => {
        // Act
        const rendered = await renderForLocale("en");

        // Assert
        expect(rendered.list.contentDateText).toBe("20 January 2025");
        expect(rendered.list.publishedDateText).toBe("3 February 2025");
      });

      it("should format the content and published dates with Welsh month names when locale is cy", async () => {
        // Act
        const rendered = await renderForLocale("cy");

        // Assert
        expect(rendered.list.contentDateText).toBe("20 Ionawr 2025");
        expect(rendered.list.publishedDateText).toBe("3 Chwefror 2025");
      });
    });

    it("should show the Welsh data source label for a manual upload when locale is cy", async () => {
      // Arrange
      const req = mockRequest({ query: { artefactId: "test-123" } });
      const res = mockResponse();
      res.locals.locale = "cy";
      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: "test-123",
        locationId: "1",
        listTypeId: 999,
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL_UPLOAD"
      } as never);
      vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
      vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
      vi.mocked(determineListType).mockReturnValue("press");
      vi.mocked(extractPressCases).mockReturnValue(mockCases);
      vi.mocked(calculatePagination).mockReturnValue({
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
        itemsPerPage: 1000,
        hasNext: false,
        hasPrevious: false,
        pageNumbers: [1]
      });

      // Act
      await getHandler(req, res);

      // Assert
      expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ dataSource: "Lanlwytho â Llaw" }));
    });
  });

  describe("POST", () => {
    it("should redirect with artefactId only when no filters provided", async () => {
      const req = mockRequest({
        body: { artefactId: "test-123" }
      });
      const res = mockResponse();

      await postHandler(req, res);

      expect(res.redirect).toHaveBeenCalledWith("/sjp-press-list?artefactId=test-123");
    });

    it("should redirect with all filter parameters", async () => {
      const req = mockRequest({
        body: {
          artefactId: "test-123",
          postcode: "SW1A",
          prosecutor: "CPS"
        }
      });
      const res = mockResponse();

      await postHandler(req, res);

      expect(res.redirect).toHaveBeenCalledWith("/sjp-press-list?artefactId=test-123&postcode=SW1A&prosecutor=CPS");
    });

    it("should trim postcode whitespace", async () => {
      const req = mockRequest({
        body: {
          artefactId: "test-123",
          postcode: "  M1  "
        }
      });
      const res = mockResponse();

      await postHandler(req, res);

      expect(res.redirect).toHaveBeenCalledWith("/sjp-press-list?artefactId=test-123&postcode=M1");
    });

    it("should skip empty filter parameters", async () => {
      const req = mockRequest({
        body: {
          artefactId: "test-123",
          postcode: undefined,
          prosecutor: null
        }
      });
      const res = mockResponse();

      await postHandler(req, res);

      expect(res.redirect).toHaveBeenCalledWith("/sjp-press-list?artefactId=test-123");
    });
  });

  describe("requireVerifiedWithProvenance middleware", () => {
    const middleware = GET[0];

    const mockNext = vi.fn() as unknown as NextFunction;

    it("should allow system admin to bypass provenance check", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "SYSTEM_ADMIN" }
      } as Partial<Request>);
      const res = mockResponse();

      await middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it("should redirect to sign-in when user is not verified", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "BASIC" },
        originalUrl: "/sjp-press-list?artefactId=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should redirect to sign-in when user has no provenance", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "VERIFIED", provenance: undefined },
        originalUrl: "/sjp-press-list?artefactId=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should redirect to sign-in when artefactId is missing", async () => {
      const req = mockRequest({
        query: {},
        user: { role: "VERIFIED", provenance: "PI_AAD" },
        originalUrl: "/sjp-press-list",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should redirect to sign-in when artefactId is not a valid UUID", async () => {
      const req = mockRequest({
        query: { artefactId: "invalid-id" },
        user: { role: "VERIFIED", provenance: "PI_AAD" },
        originalUrl: "/sjp-press-list?artefactId=invalid-id",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should redirect to sign-in when artefact is not found", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "VERIFIED", provenance: "PI_AAD" },
        originalUrl: "/sjp-press-list?artefactId=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      vi.mocked(prisma.artefact.findUnique).mockResolvedValue(null);

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should redirect to sign-in when list type is not found", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "VERIFIED", provenance: "PI_AAD" },
        originalUrl: "/sjp-press-list?artefactId=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", listTypeId: 24 } as never);
      vi.mocked(prisma.listType.findUnique).mockResolvedValue(null);

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should redirect to sign-in when user provenance does not match allowed provenance", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "VERIFIED", provenance: "CRIME_IDAM" },
        originalUrl: "/sjp-press-list?artefactId=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", listTypeId: 24 } as never);
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ id: 24, allowedProvenance: ["PI_AAD"] } as never);

      await middleware(req, res, mockNext);

      expect(res.redirect).toHaveBeenCalledWith("/sign-in");
    });

    it("should call next when user provenance matches allowed provenance", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "VERIFIED", provenance: "PI_AAD" },
        originalUrl: "/sjp-press-list?artefactId=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", listTypeId: 24 } as never);
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ id: 24, allowedProvenance: ["PI_AAD"] } as never);

      await middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });

    it("should support comma-separated allowed provenance", async () => {
      const req = mockRequest({
        query: { artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
        user: { role: "VERIFIED", provenance: "CFT_IDAM" },
        originalUrl: "/sjp-press-list?artefactId=a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        session: {}
      } as Partial<Request>);
      const res = mockResponse();

      vi.mocked(prisma.artefact.findUnique).mockResolvedValue({ artefactId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", listTypeId: 24 } as never);
      vi.mocked(prisma.listType.findUnique).mockResolvedValue({ id: 24, allowedProvenance: ["PI_AAD", "CFT_IDAM"] } as never);

      await middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    });
  });
});

interface RenderedPressList {
  cases: Array<{ formattedDateOfBirth: string | null; rawDateOfBirth: string | null }>;
  list: { contentDateText: string; publishedDateText: string };
}
