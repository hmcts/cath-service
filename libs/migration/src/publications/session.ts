import "express-session";
import type { OgTestUploadResult } from "./og-test-upload.js";
import type { PublicationMigrationOptions } from "./options-validation.js";
import type { NewDataCounts, PreviewCounts, PreviewPublication } from "./preview.js";

declare module "express-session" {
  interface SessionData {
    migrationPublications?: MigrationPublicationsSession;
  }
}

export interface MigrationPublicationsSession {
  // Options chosen on /migration-publications and what OG CaTH had for them when Start migration was selected, held
  // until the admin confirms on /migration-publications-confirm, so that page and its reloads never call OG CaTH
  pendingConfirmation?: { options: PublicationMigrationOptions; countedAt: string; counts: PreviewCounts; publication?: PreviewPublication };
  // The latest Check for new data, shown in the summary until the admin checks again
  newDataCheck?: { checkedAt: string; options: PublicationMigrationOptions; counts: NewDataCounts };
  // TEMPORARY: the latest upload of OG CaTH's test data to OG CaTH, shown on /migration-publications-og-test-upload
  ogTestUpload?: { uploadedAt: string; results: OgTestUploadResult[] };
}
