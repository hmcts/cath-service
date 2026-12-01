import type { Journey } from "../../core/index.js";
import type { CathJourneyData } from "./index.js";
import { link, primaryButton } from "./steps.js";

// CaTH's side of pip/journeys/blob-resubmit.ts: browse the blob explorer to the seeded civil and
// family publication and re-submit its subscriptions.

export const blobResubmit: Journey = {
  id: "blob-explorer-resubmit",
  description: "System admin browses the blob explorer to a publication and re-submits its subscriptions",
  viewAs: "system-admin",
  run: async ({ page, goto, act, checkpoint, data }) => {
    const seeded = (data as unknown as CathJourneyData).seed?.publications["civil-and-family-daily-cause-list"];
    if (!seeded) throw new Error("CaTH was not seeded with civil-and-family-daily-cause-list");

    await goto("/system-admin-dashboard");
    await act("blob explorer card", () => link(page, "/blob-view-locations").click());
    await checkpoint("blob-view-locations");
    await act(`open location ${seeded.locationId}`, () => page.locator(`main a[href$="locationId=${seeded.locationId}"]`).first().click());
    await checkpoint("blob-view-publications");
    await act("open the civil and family publication", () => page.locator(`main a[href*="artefactId=${seeded.artefactId}"]`).first().click());
    await checkpoint("blob-view-publication");
    await act("re-submit subscriptions", () => primaryButton(page).click());
    await checkpoint("blob-view-subscription-resubmit-confirmation");
    await act("confirm", () => primaryButton(page).click());
    await checkpoint("blob-view-subscription-resubmit-confirmed");
  }
};
