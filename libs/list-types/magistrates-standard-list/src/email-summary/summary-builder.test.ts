import { describe, expect, it } from "vitest";
import type { MagistratesStandardList } from "../models/types.js";
import { extractCaseSummary } from "./summary-builder.js";

const BASE: MagistratesStandardList = {
  document: { publicationDate: "2025-01-13T09:30:00.000Z" },
  venue: {},
  courtLists: []
};

function makeJson(
  hearings: MagistratesStandardList["courtLists"][0]["courtHouse"]["courtRoom"][0]["session"][0]["sittings"][0]["hearing"]
): MagistratesStandardList {
  return {
    ...BASE,
    courtLists: [
      {
        courtHouse: {
          courtHouseName: "Test Court",
          courtRoom: [
            {
              courtRoomName: "Court 1",
              session: [{ sittings: [{ sittingStart: "2025-01-13T10:00:00.000Z", hearing: hearings }] }]
            }
          ]
        }
      }
    ]
  };
}

describe("extractCaseSummary", () => {
  it("should include middle name in defendant name", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          case: [
            {
              caseUrn: "URN001",
              party: [
                {
                  partyRole: "DEFENDANT",
                  individualDetails: {
                    individualForenames: "John",
                    individualMiddleName: "Edward",
                    individualSurname: "Smith"
                  }
                }
              ]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Name")?.value).toBe("Smith, John Edward");
  });

  it("should include middle name in applicant name", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          application: [
            {
              applicationReference: "APP001",
              party: [
                {
                  subject: true,
                  individualDetails: {
                    individualForenames: "Jane",
                    individualMiddleName: "Marie",
                    individualSurname: "Doe"
                  }
                }
              ]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Name")?.value).toBe("Doe, Jane Marie");
  });

  it("should join all offence titles with comma for defendant", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          case: [
            {
              caseUrn: "URN002",
              party: [
                {
                  partyRole: "DEFENDANT",
                  individualDetails: { individualForenames: "Bob", individualSurname: "Jones" },
                  offence: [{ offenceTitle: "Drink driving" }, { offenceTitle: "Assault by beating" }, { offenceTitle: "Criminal damage" }]
                }
              ]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Offence")?.value).toBe("Drink driving, Assault by beating, Criminal damage");
  });

  it("should display offences for application subject party", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          application: [
            {
              applicationReference: "APP002",
              party: [
                {
                  subject: true,
                  organisationDetails: { organisationName: "Respondent Ltd" },
                  offence: [{ offenceTitle: "Breach of order" }, { offenceTitle: "Contempt of court" }]
                }
              ]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Offence")?.value).toBe("Breach of order, Contempt of court");
  });

  it("should not include Offence field when no offences present", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          case: [
            {
              caseUrn: "URN003",
              party: [{ partyRole: "DEFENDANT", individualDetails: { individualForenames: "Ann", individualSurname: "Brown" } }]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Offence")).toBeUndefined();
  });

  it("should include prosecuting authority for cases", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          case: [
            {
              caseUrn: "URN004",
              party: [
                { partyRole: "DEFENDANT", individualDetails: { individualForenames: "Tom", individualSurname: "Hill" } },
                { partyRole: "PROSECUTING_AUTHORITY", organisationDetails: { organisationName: "Crown Prosecution Service" } }
              ]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Prosecuting authority")?.value).toBe("Crown Prosecution Service");
  });

  it("should include prosecuting authority field with empty value when the prosecutor party has an empty name", () => {
    // Arrange
    const json = makeJson([
      {
        case: [
          {
            caseUrn: "URN007",
            party: [
              { partyRole: "DEFENDANT", individualDetails: { individualForenames: "Kim", individualSurname: "Lee" } },
              { partyRole: "PROSECUTING_AUTHORITY" }
            ]
          }
        ]
      }
    ]);

    // Act
    const result = extractCaseSummary(json);

    // Assert
    const field = result[0].find((f) => f.label === "Prosecuting authority");
    expect(field).toBeDefined();
    expect(field?.value).toBe("");
  });

  it("should include prosecuting authority field with empty value when no prosecutor party exists", () => {
    // Arrange
    const json = makeJson([
      {
        case: [
          {
            caseUrn: "URN008",
            party: [{ partyRole: "DEFENDANT", individualDetails: { individualForenames: "Ray", individualSurname: "Ford" } }]
          }
        ]
      }
    ]);

    // Act
    const result = extractCaseSummary(json);

    // Assert
    const field = result[0].find((f) => f.label === "Prosecuting authority");
    expect(field).toBeDefined();
    expect(field?.value).toBe("");
  });

  it("should fall back to organisation name when individual details are empty", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          application: [
            {
              applicationReference: "AppRefB",
              party: [
                {
                  subject: true,
                  individualDetails: { individualForenames: "", individualSurname: "" },
                  organisationDetails: { organisationName: "This is an organisation" }
                }
              ]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Name")?.value).toBe("This is an organisation");
  });

  it("should include prosecuting authority for applications", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          application: [
            {
              applicationReference: "APP005",
              party: [
                { subject: true, individualDetails: { individualForenames: "Eve", individualSurname: "North" } },
                { partyRole: "PROSECUTING_AUTHORITY", organisationDetails: { organisationName: "Prosecuting Authority Name E" } }
              ]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Prosecuting authority")?.value).toBe("Prosecuting Authority Name E");
  });

  it("should include prosecuting authority field with empty value when application has no prosecutor party", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          application: [
            {
              applicationReference: "APP006",
              party: [{ subject: true, individualDetails: { individualForenames: "Ivy", individualSurname: "West" } }]
            }
          ]
        }
      ])
    );

    const field = result[0].find((f) => f.label === "Prosecuting authority");
    expect(field).toBeDefined();
    expect(field?.value).toBe("");
  });

  it("should not include Offence field for applications with no offences", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          application: [
            {
              applicationReference: "APP003",
              party: [{ subject: true, organisationDetails: { organisationName: "Test Org" } }]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Offence")).toBeUndefined();
  });

  it("should return empty name when party has neither individual nor organisation details", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          case: [
            {
              caseUrn: "URN005",
              party: [{ partyRole: "DEFENDANT" }]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Name")).toBeUndefined();
  });

  it("should include hearing type for case hearings when present", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          hearingType: "First hearing",
          case: [
            {
              caseUrn: "URN006",
              party: [{ partyRole: "DEFENDANT", individualDetails: { individualForenames: "Sam", individualSurname: "Green" } }]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Hearing type")?.value).toBe("First hearing");
  });

  it("should include hearing type for application hearings when present", () => {
    const result = extractCaseSummary(
      makeJson([
        {
          hearingType: "Restraining order",
          application: [
            {
              applicationReference: "APP004",
              party: [{ subject: true, organisationDetails: { organisationName: "Applicant Org" } }]
            }
          ]
        }
      ])
    );

    expect(result[0].find((f) => f.label === "Hearing type")?.value).toBe("Restraining order");
  });
});

describe("extractCaseSummary field order and optional parties", () => {
  it("should produce the full field list in order for a case and an application in the same hearing", () => {
    // Arrange
    const json = makeJson([
      {
        hearingType: "Trial",
        case: [
          {
            caseUrn: "URN1",
            party: [
              { partyRole: "DEFENDANT", individualDetails: { individualForenames: "Ann", individualSurname: "Lee" }, offence: [{ offenceTitle: "Theft" }] },
              { partyRole: "PROSECUTING_AUTHORITY", organisationDetails: { organisationName: "CPS" } }
            ]
          }
        ],
        application: [
          {
            applicationReference: "APP1",
            party: [
              { subject: true, organisationDetails: { organisationName: "Acme Ltd" }, offence: [{ offenceTitle: "Fraud" }] },
              { partyRole: "PROSECUTING_AUTHORITY", organisationDetails: { organisationName: "TfL" } }
            ]
          }
        ]
      }
    ] as never);

    // Act
    const result = extractCaseSummary(json);

    // Assert
    expect(result).toEqual([
      [
        { label: "Name", value: "Lee, Ann" },
        { label: "Prosecuting authority", value: "CPS" },
        { label: "Reference", value: "URN1" },
        { label: "Hearing type", value: "Trial" },
        { label: "Offence", value: "Theft" }
      ],
      [
        { label: "Name", value: "Acme Ltd" },
        { label: "Prosecuting authority", value: "TfL" },
        { label: "Reference", value: "APP1" },
        { label: "Hearing type", value: "Trial" },
        { label: "Offence", value: "Fraud" }
      ]
    ]);
  });

  it("should omit Name and Offence when a case has no defendant party", () => {
    // Arrange
    const json = makeJson([
      { case: [{ caseUrn: "URN2", party: [{ partyRole: "PROSECUTING_AUTHORITY", organisationDetails: { organisationName: "CPS" } }] }] }
    ] as never);

    // Act
    const result = extractCaseSummary(json);

    // Assert
    expect(result).toEqual([
      [
        { label: "Prosecuting authority", value: "CPS" },
        { label: "Reference", value: "URN2" }
      ]
    ]);
  });

  it("should omit Name and Offence when an application has no subject party or no party array", () => {
    // Arrange
    const json = makeJson([{ application: [{ applicationReference: "APP2" }, { applicationReference: "APP3", party: [{ partyRole: "OTHER" }] }] }] as never);

    // Act
    const result = extractCaseSummary(json);

    // Assert
    expect(result).toEqual([
      [
        { label: "Prosecuting authority", value: "" },
        { label: "Reference", value: "APP2" }
      ],
      [
        { label: "Prosecuting authority", value: "" },
        { label: "Reference", value: "APP3" }
      ]
    ]);
  });

  it("should omit Name when the subject party has no name", () => {
    // Arrange
    const json = makeJson([{ application: [{ applicationReference: "APP4", party: [{ subject: true, individualDetails: {} }] }] }] as never);

    // Act
    const result = extractCaseSummary(json);

    // Assert
    expect(result).toEqual([
      [
        { label: "Prosecuting authority", value: "" },
        { label: "Reference", value: "APP4" }
      ]
    ]);
  });

  it("should return an empty array when a hearing has neither cases nor applications", () => {
    // Arrange
    const json = makeJson([{ hearingType: "Trial" }] as never);

    // Act
    const result = extractCaseSummary(json);

    // Assert
    expect(result).toEqual([]);
  });
});
