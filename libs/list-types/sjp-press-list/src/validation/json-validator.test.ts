import { describe, expect, it } from "vitest";
import { validateSjpPressList } from "./json-validator.js";

const VALID_DATA = {
  document: { publicationDate: "2025-01-01T10:00:00.000Z" },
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
                        case: [{ caseUrn: "ABC12345" }],
                        party: [{ partyRole: "ACCUSED", individualDetails: { individualSurname: "Smith" } }],
                        offence: [{ offenceTitle: "drink driving", reportingRestriction: false }]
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

describe("validateSjpPressList", () => {
  it("should return valid when all required fields are present", () => {
    const result = validateSjpPressList(VALID_DATA);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("should return invalid when document is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.document;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when courtLists is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when document.publicationDate is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.document.publicationDate;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when courtLists[0].courtHouse is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when courtLists[0].courtHouse.courtRoom is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when courtRoom[0].session is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when session[0].sittings is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when sittings[0].hearing is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when hearing[0].case is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].case;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when hearing[0].party is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when hearing[0].offence is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].offence;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when case[0].caseUrn is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].case[0].caseUrn;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when party[0].partyRole is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party[0].partyRole;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when offence[0].offenceTitle is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].offence[0].offenceTitle;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when offence[0].reportingRestriction is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].offence[0].reportingRestriction;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when an accused party has neither individualDetails nor organisationDetails", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    delete data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party[0].individualDetails;
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return valid when an accused party is an organisation", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party[0] = {
      partyRole: "ACCUSED",
      organisationDetails: { organisationName: "Acme Ltd" }
    };
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(true);
  });

  it("should return invalid when a prosecutor party has no organisationDetails", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party.push({ partyRole: "PROSECUTOR" });
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("should return invalid when organisationDetails.organisationName is missing", () => {
    const data = JSON.parse(JSON.stringify(VALID_DATA));
    data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party.push({ partyRole: "PROSECUTOR", organisationDetails: {} });
    const result = validateSjpPressList(data);
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  describe("dateOfBirth", () => {
    const withDateOfBirth = (dateOfBirth: string) => {
      const data = JSON.parse(JSON.stringify(VALID_DATA));
      data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party[0].individualDetails.dateOfBirth = dateOfBirth;
      return data;
    };

    // 31/02/1990 matches the format; impossible dates are left to the display fallback
    it.each(["13/01/1990", "31/02/1990", ""])("should return valid when dateOfBirth is %j", (dateOfBirth) => {
      const result = validateSjpPressList(withDateOfBirth(dateOfBirth));

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("should return valid when dateOfBirth is missing", () => {
      const data = JSON.parse(JSON.stringify(VALID_DATA));

      const result = validateSjpPressList(data);

      expect(data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party[0].individualDetails).not.toHaveProperty("dateOfBirth");
      expect(result.isValid).toBe(true);
    });

    it.each(["unknown", "01/02/90", "01-02-1990", "1990-01-13T00:00:00Z", "1990-01-13", " ", "<b>01/01/1990</b>"])(
      "should return invalid when dateOfBirth is %j",
      (dateOfBirth) => {
        const result = validateSjpPressList(withDateOfBirth(dateOfBirth));

        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
      }
    );

    it.each(["unknown", "01/02/90", "01-02-1990", "1990-01-13T00:00:00Z"])("should explain the expected format when dateOfBirth is %j", (dateOfBirth) => {
      const result = validateSjpPressList(withDateOfBirth(dateOfBirth));

      expect(result.errors).toEqual([
        expect.objectContaining({
          instancePath: "/courtLists/0/courtHouse/courtRoom/0/session/0/sittings/0/hearing/0/party/0/individualDetails/dateOfBirth",
          message: "Date of birth must be in the format dd/MM/yyyy, for example 13/01/1990"
        })
      ]);
    });

    it("should keep the default message for other pattern errors", () => {
      const data = JSON.parse(JSON.stringify(VALID_DATA));
      data.courtLists[0].courtHouse.courtRoom[0].session[0].sittings[0].hearing[0].party[0].individualDetails.individualSurname = "<b>Smith</b>";

      const result = validateSjpPressList(data);

      expect(result.isValid).toBe(false);
      expect(result.errors).not.toContainEqual(expect.objectContaining({ message: "Date of birth must be in the format dd/MM/yyyy, for example 13/01/1990" }));
    });
  });
});
