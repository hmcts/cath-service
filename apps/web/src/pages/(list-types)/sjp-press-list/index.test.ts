import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./index.js";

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
vi.mock("@hmcts/publication", () => ({
  getPublicationJson: vi.fn(),
  PROVENANCE_LABELS: {
    MANUAL_UPLOAD: "Manual Upload",
    SNL: "SNL",
    COMMON_PLATFORM: "Common Platform",
    CP_CATH: "CP-CaTH",
    PDDA: "PDDA"
  },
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
import { canAccessPublicationData, getArtefactById, getPublicationJson } from "@hmcts/publication";
import { sjpPressListEn, validateSjpPressList } from "@hmcts/sjp-press-list";

describe("SJP Press List Controller", () => {
  const ARTEFACT_UUID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  const getHandler = GET;
  const postHandler = POST;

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

    it("should render 400 error when artefactId is not a valid UUID", async () => {
      // Arrange
      const req = mockRequest({ query: { artefactId: "not-a-uuid" } });
      const res = mockResponse();

      // Act
      await getHandler(req, res);

      // Assert
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.render).toHaveBeenCalledWith("errors/400", expect.objectContaining({ locale: "en" }));
      expect(getArtefactById).not.toHaveBeenCalled();
    });

    describe("access by sensitivity", () => {
      const artefact = {
        artefactId: ARTEFACT_UUID,
        locationId: "1",
        contentDate: new Date("2025-01-20"),
        provenance: "MANUAL_UPLOAD",
        sensitivity: "PUBLIC"
      };

      beforeEach(() => {
        vi.mocked(getArtefactById).mockResolvedValue(artefact as never);
        vi.mocked(getPublicationJson).mockResolvedValue(mockJsonData);
        vi.mocked(validateSjpPressList).mockReturnValue({ isValid: true, errors: [], schemaVersion: "1.0" });
        vi.mocked(determineListType).mockReturnValue("press");
        vi.mocked(extractPressCases).mockReturnValue(mockCases);
      });

      it("should render the list for an unauthenticated user when the publication is accessible", async () => {
        // Arrange
        vi.mocked(getBlobProperties).mockResolvedValue({ size: 1024 });
        const req = mockRequest({ query: { artefactId: ARTEFACT_UUID } });
        const res = mockResponse();

        // Act
        await getHandler(req, res);

        // Assert
        expect(canAccessPublicationData).toHaveBeenCalledWith(undefined, artefact, expect.objectContaining({ name: "SJP_PRESS_LIST" }));
        expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ downloadDisclaimerUrl: null }));
        expect(res.status).not.toHaveBeenCalled();
      });

      it("should render the list for a CFT_IDAM verified user when the publication is accessible", async () => {
        // Arrange
        const user = { role: "VERIFIED", provenance: "CFT_IDAM" };
        const req = mockRequest({ query: { artefactId: ARTEFACT_UUID }, user: user as never });
        const res = mockResponse();

        // Act
        await getHandler(req, res);

        // Assert
        expect(canAccessPublicationData).toHaveBeenCalledWith(user, artefact, expect.objectContaining({ name: "SJP_PRESS_LIST" }));
        expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ list: expect.objectContaining({ artefactId: ARTEFACT_UUID }) }));
        expect(res.status).not.toHaveBeenCalled();
      });

      it("should render 403 for an unauthenticated user when the publication is not accessible", async () => {
        // Arrange
        vi.mocked(canAccessPublicationData).mockReturnValue(false);
        const req = mockRequest({ query: { artefactId: ARTEFACT_UUID } });
        const res = mockResponse();

        // Act
        await getHandler(req, res);

        // Assert
        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.render).toHaveBeenCalledWith("errors/403", expect.any(Object));
        expect(res.redirect).not.toHaveBeenCalled();
      });
    });

    it("should render 404 error when the artefact's list type is hidden", async () => {
      // Arrange
      const req = mockRequest({ query: { artefactId: ARTEFACT_UUID } });
      const res = mockResponse();
      vi.mocked(getArtefactById).mockResolvedValue(null);

      // Act
      await getHandler(req, res);

      // Assert
      expect(getArtefactById).toHaveBeenCalledWith(ARTEFACT_UUID);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(getPublicationJson).not.toHaveBeenCalled();
    });

    it("should render 404 error when list is not found", async () => {
      const req = mockRequest({ query: { artefactId: ARTEFACT_UUID } });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue(null);

      await getHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.render).toHaveBeenCalledWith("errors/404", expect.objectContaining({ locale: "en" }));
    });

    it("should render 403 error when user cannot access publication", async () => {
      const req = mockRequest({ query: { artefactId: ARTEFACT_UUID } });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: ARTEFACT_UUID,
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
      const req = mockRequest({ query: { artefactId: ARTEFACT_UUID } });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: ARTEFACT_UUID,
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
        query: { artefactId: ARTEFACT_UUID, page: "2" }
      });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: ARTEFACT_UUID,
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
      const req = mockRequest({ query: { artefactId: ARTEFACT_UUID }, path: "/sjp-press-list-new-cases" });
      const res = mockResponse();
      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: ARTEFACT_UUID,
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
          artefactId: ARTEFACT_UUID,
          page: "1",
          postcode: "SW1A",
          prosecutor: "CPS"
        }
      });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: ARTEFACT_UUID,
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
        query: { artefactId: ARTEFACT_UUID, showFilter: "true" }
      });
      const res = mockResponse();

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: ARTEFACT_UUID,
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
        vi.mocked(getArtefactById).mockResolvedValue({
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
        await getHandler(req, res);

        // Assert
        expect(res.render).toHaveBeenCalledWith(
          "sjp-press-list",
          expect.objectContaining({ downloadDisclaimerUrl: `/list-download-disclaimer?artefactId=${ARTEFACT_ID}` })
        );
        expect(getBlobProperties).toHaveBeenCalledWith(`${ARTEFACT_ID}.pdf`, CONTAINER.PUBLICATIONS);
        expect(getBlobProperties).toHaveBeenCalledWith(`${ARTEFACT_ID}.xlsx`, CONTAINER.PUBLICATIONS);
      });

      it("should pass downloadDisclaimerUrl when the user is a system admin and a blob exists", async () => {
        // Arrange
        vi.mocked(getBlobProperties).mockResolvedValue({ size: 1024 });
        const req = mockRequest({ query: { artefactId: ARTEFACT_ID }, user: { role: "SYSTEM_ADMIN" } as never });
        const res = mockResponse();

        // Act
        await getHandler(req, res);

        // Assert
        expect(res.render).toHaveBeenCalledWith(
          "sjp-press-list",
          expect.objectContaining({ downloadDisclaimerUrl: `/list-download-disclaimer?artefactId=${ARTEFACT_ID}` })
        );
      });

      it("should pass null downloadDisclaimerUrl and not query Blob Storage when the user is not signed in", async () => {
        // Arrange
        vi.mocked(getBlobProperties).mockResolvedValue({ size: 1024 });
        const req = mockRequest({ query: { artefactId: ARTEFACT_ID } });
        const res = mockResponse();

        // Act
        await getHandler(req, res);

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
        await getHandler(req, res);

        // Assert
        expect(res.render).toHaveBeenCalledWith("sjp-press-list", expect.objectContaining({ downloadDisclaimerUrl: null }));
        expect(res.status).not.toHaveBeenCalledWith(500);
        consoleErrorSpy.mockRestore();
      });
    });

    it("should use Welsh translations when locale is cy", async () => {
      const req = mockRequest({
        query: { artefactId: ARTEFACT_UUID }
      });
      const res = mockResponse();
      res.locals.locale = "cy";

      vi.mocked(getArtefactById).mockResolvedValue({
        artefactId: ARTEFACT_UUID,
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
  });

  describe("POST", () => {
    it("should ignore form values that are not strings", async () => {
      // Arrange
      const req = mockRequest({
        body: {
          artefactId: { toString: "x" },
          postcode: { a: "x" },
          prosecutor: ["CPS", { b: "y" }]
        }
      });
      const res = mockResponse();

      // Act
      await postHandler(req, res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/sjp-press-list?artefactId=&prosecutor=CPS");
    });
    it("should redirect with an empty artefactId when the request has no body", async () => {
      // Arrange
      const req = mockRequest({ body: undefined });
      const res = mockResponse();

      // Act
      await postHandler(req, res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/sjp-press-list?artefactId=");
    });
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

    it("should redirect without a user signed in", async () => {
      // Arrange
      const req = mockRequest({ body: { artefactId: ARTEFACT_UUID, prosecutor: "CPS" } });
      const res = mockResponse();

      // Act
      await postHandler(req, res);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith(`/sjp-press-list?artefactId=${ARTEFACT_UUID}&prosecutor=CPS`);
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
});
