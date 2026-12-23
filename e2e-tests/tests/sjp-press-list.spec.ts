import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createUniqueTestLocation } from "../utils/dynamic-test-data.js";
import { uploadTestPublication } from "../utils/publication-upload.js";
import { createVerifiedTestUser, loginAsTestUser, type VerifiedTestUser } from "../utils/verified-user-helpers.js";

const PRESS_LIST_HEADING = "Single Justice Procedure cases - Press view (Full list)";
const PRESS_LIST_HEADING_CY = "Achosion Gweithdrefn Un Ynad - Golwg i'r Wasg (Rhestr Lawn)";
const ACCESS_DENIED_HEADING = "Access Denied";

// Helper function to create SJP press list payload
function createSjpPressListPayload(locationId: number, sensitivity: Sensitivity) {
  // Postcodes must match pattern ^([A-Za-z]{2}|[A-Za-z][0-9])$ - short UK postcode areas only
  const postcodes = ["SW", "M1", "B1", "E1", "BS", "LS"];
  const prosecutors = ["TV Licensing", "Thames Valley Police", "Manchester City Council"];
  const offences = [
    { title: "Use a television set without a licence", wording: "Failed to pay TV license fee" },
    { title: "Exceed the speed limit on a restricted road", wording: "Driving at 45mph in a 30mph zone" },
    { title: "Fail to comply with red traffic light", wording: "Failed to stop at red light" },
    { title: "Use a hand-held mobile telephone whilst driving", wording: "Using phone while driving on M1" }
  ];
  const names = [
    { forenames: "John", surname: "Smith", dob: "1985-05-15", age: 40 },
    // dd/MM/yyyy is almost certainly the format the live feed sends (as PIP assumed); "unknown" checks a value the parser cannot read is shown as sent
    { forenames: "Jane", surname: "Doe", dob: "22/08/1990", age: 34 },
    { forenames: "Bob", surname: "Wilson", dob: "1982-03-10", age: 43 },
    { forenames: "Alice", surname: "Brown", dob: "unknown", age: 29 }
  ];

  const hearings = [];

  for (let i = 0; i < 15; i++) {
    const postcode = postcodes[i % postcodes.length];
    const prosecutor = prosecutors[i % prosecutors.length];
    const offence = offences[i % offences.length];
    const name = names[i % names.length];

    hearings.push({
      case: [{ caseUrn: `URN-2025-${String(i + 1).padStart(6, "0")}` }],
      party: [
        {
          partyRole: "ACCUSED",
          individualDetails: {
            title: "Mr",
            individualForenames: name.forenames,
            individualSurname: name.surname,
            dateOfBirth: name.dob,
            age: name.age,
            address: {
              line: [`${i + 100} Test Street`],
              town: "Bristol",
              county: "Avon",
              postCode: postcode
            }
          }
        },
        {
          partyRole: "PROSECUTOR",
          organisationDetails: {
            organisationName: prosecutor
          }
        }
      ],
      offence: [
        {
          offenceTitle: offence.title,
          offenceWording: offence.wording,
          reportingRestriction: false
        }
      ]
    });
  }

  // Use dates that span the current date to ensure publication is visible
  const today = new Date();
  const displayFrom = new Date(today);
  displayFrom.setDate(displayFrom.getDate() - 7);
  const displayTo = new Date(today);
  displayTo.setDate(displayTo.getDate() + 365);

  const contentDate = today.toISOString().split("T")[0];

  return {
    upload: {
      locationId,
      listTypeName: "SJP_PRESS_LIST",
      sensitivity,
      contentDate,
      displayFrom: displayFrom.toISOString(),
      displayTo: displayTo.toISOString()
    },
    payload: {
      document: {
        publicationDate: `${contentDate}T09:00:00Z`,
        version: "1.0"
      },
      courtLists: [
        {
          courtHouse: {
            courtHouseName: "Bristol Magistrates' Court",
            courtHouseAddress: {
              line: ["Nelson Street"],
              town: "Bristol",
              county: "Avon",
              postCode: "BS1 2JA"
            },
            courtRoom: [
              {
                courtRoomName: "Room 1",
                session: [
                  {
                    sittings: [
                      {
                        sittingStart: `${contentDate}T09:00:00Z`,
                        sittingEnd: `${contentDate}T17:00:00Z`,
                        hearing: hearings
                      }
                    ]
                  }
                ]
              }
            ]
          }
        }
      ]
    }
  };
}

// Helper function to upload publication via API
async function uploadSjpPressListViaApi(locationId: number, sensitivity: Sensitivity): Promise<string> {
  const { upload, payload } = createSjpPressListPayload(locationId, sensitivity);
  const { artefactId } = await uploadTestPublication({ ...upload, payload, mirrorJsonToWeb: true });
  return artefactId;
}

test.describe("SJP Press List @nightly", () => {
  let publicListUrl: string;
  let privateListUrl: string;
  let classifiedListUrl: string;
  let pressUser: VerifiedTestUser;
  let cftUser: VerifiedTestUser;

  test.beforeAll(async () => {
    // A Classified SJP press list is only for PI_AAD users; Public and Private ones follow sensitivity alone
    pressUser = await createVerifiedTestUser({ provenance: "PI_AAD", label: "sjp-press" });
    cftUser = await createVerifiedTestUser({ provenance: "CFT_IDAM", label: "sjp-press-cft" });
    // One court per sensitivity: an upload to the same court, list type, date and language overwrites the earlier artefact
    const [publicId, privateId, classifiedId] = await Promise.all(
      (["PUBLIC", "PRIVATE", "CLASSIFIED"] as const).map(async (sensitivity) => {
        const testLocation = await createUniqueTestLocation({ namePrefix: `SJP Press ${sensitivity} Test Court` });
        return uploadSjpPressListViaApi(testLocation.locationId, sensitivity);
      })
    );
    publicListUrl = `/sjp-press-list?artefactId=${publicId}`;
    privateListUrl = `/sjp-press-list?artefactId=${privateId}`;
    classifiedListUrl = `/sjp-press-list?artefactId=${classifiedId}`;
  });

  test("unauthenticated user can view a public SJP press list but not restricted ones @nightly", async ({ page }) => {
    await page.goto(publicListUrl);
    await expect(page.getByRole("heading", { name: PRESS_LIST_HEADING, level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download a copy" })).toHaveCount(0);

    const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    await page.goto(`${publicListUrl}&lng=cy`);
    await expect(page.getByRole("heading", { name: PRESS_LIST_HEADING_CY, level: 1 })).toBeVisible();

    await page.goto(`${privateListUrl}&lng=en`);
    await expect(page.getByRole("heading", { name: ACCESS_DENIED_HEADING, level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/sjp-press-list");

    await page.goto(classifiedListUrl);
    await expect(page.getByRole("heading", { name: ACCESS_DENIED_HEADING, level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/sjp-press-list");
  });

  test("CFT verified user can view public and private SJP press lists but not classified ones @nightly", async ({ page }) => {
    await loginAsTestUser(page, cftUser);

    await page.goto(publicListUrl);
    await expect(page.getByRole("heading", { name: PRESS_LIST_HEADING, level: 1 })).toBeVisible();

    await page.goto(privateListUrl);
    await expect(page.getByRole("heading", { name: PRESS_LIST_HEADING, level: 1 })).toBeVisible();

    const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    await page.goto(classifiedListUrl);
    await expect(page.getByRole("heading", { name: ACCESS_DENIED_HEADING, level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/sjp-press-list");
  });

  test.describe("PI_AAD verified user on a classified list", () => {
    test.beforeEach(async ({ page }) => {
      await loginAsTestUser(page, pressUser);
    });

    test("should display press list page with required elements", async ({ page }) => {
      await page.goto(classifiedListUrl);

      // Check page heading
      await expect(page.getByRole("heading", { name: PRESS_LIST_HEADING, level: 1 })).toBeVisible();

      // Check details component
      await expect(page.getByText("What are Single Justice Procedure cases?")).toBeVisible();

      // Check Show/Hide filters button
      await expect(page.getByRole("button", { name: /filters/ })).toBeVisible();

      // Check dates of birth: ISO and dd/MM/yyyy are shown as parsed dates, an unreadable value as sent
      const caseSummary = (name: string) => page.locator(".govuk-summary-list").filter({ hasText: name }).first();
      await expect(caseSummary("John Smith")).toContainText("15 May 1985 (40)");
      await expect(caseSummary("Jane Doe")).toContainText("22 August 1990 (34)");
      await expect(caseSummary("Alice Brown")).toContainText("unknown (29)");

      // Test accessibility (disable region rule - known site-wide issue)
      const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
      expect(accessibilityScanResults.violations).toEqual([]);
    });

    test("user can use filter functionality @nightly", async ({ page }) => {
      await page.goto(classifiedListUrl);

      // The MOJ FilterToggleButton shows/hides the .moj-filter element via the
      // moj-js-hidden class (gated on .js-enabled).
      const filterPanel = page.locator("#filter-panel .moj-filter");

      // Initially filters should be hidden
      await expect(filterPanel).toBeHidden();

      // Show filters
      await page.getByRole("button", { name: "Show filters" }).click();
      await expect(filterPanel).toBeVisible();

      // Check filter elements are present
      await expect(page.getByRole("heading", { name: "Selected filters" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Clear filters" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Apply filters" })).toBeVisible();

      // Check postcode and prosecutor filters exist
      const postcodeCheckboxes = page.locator('input[name="postcode"]');
      expect(await postcodeCheckboxes.count()).toBeGreaterThan(0);

      // Hide filters
      await page.getByRole("button", { name: "Hide filters" }).click();
      await expect(filterPanel).toBeHidden();

      // Test accessibility (disable region rule - known site-wide issue)
      const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
      expect(accessibilityScanResults.violations).toEqual([]);
    });

    test("should support Welsh language @nightly", async ({ page }) => {
      await page.goto(`${classifiedListUrl}&lng=cy`);

      // Check Welsh heading
      await expect(page.getByRole("heading", { name: PRESS_LIST_HEADING_CY, level: 1 })).toBeVisible();

      // Check Welsh button text
      await expect(page.getByRole("button", { name: /hidlwyr/i })).toBeVisible();

      // Test accessibility in Welsh (disable region rule - known site-wide issue)
      const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
      expect(accessibilityScanResults.violations).toEqual([]);
    });
  });
});

type Sensitivity = "PUBLIC" | "PRIVATE" | "CLASSIFIED";
