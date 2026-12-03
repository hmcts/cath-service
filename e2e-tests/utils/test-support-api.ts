import { type APIRequestContext, expect, type Page, request } from "@playwright/test";
import { getApiAuthToken } from "./api-auth-helpers.js";

export const API_BASE_URL = process.env.CATH_SERVICE_API_URL || process.env.API_URL || "http://localhost:3001";

interface CreateLocationInput {
  locationId?: number;
  name: string;
  welshName: string;
  email?: string;
  contactNo?: string;
  regionIds?: number[];
  subJurisdictionIds?: number[];
  locationReferences?: LocationReferenceInput[];
}

// provenanceLocationId defaults to the created location's id, provenanceLocationType to VENUE
export interface LocationReferenceInput {
  provenance: string;
  provenanceLocationId?: string;
  provenanceLocationType?: string;
}

interface CreateLocationResponse {
  locationId: number;
  name: string;
  welshName: string;
}

interface CreateUserInput {
  email: string;
  firstName: string;
  surname: string;
  userProvenance?: string;
  userProvenanceId?: string;
  role?: string;
  createdDate?: string;
  lastSignedInDate?: string;
  lastVerifiedDate?: string;
  listTypeNames?: string[];
  listLanguage?: string[];
}

interface CreateUserResponse {
  userId: string;
  email: string;
  firstName: string;
  surname: string;
}

interface CreateSubscriptionInput {
  userId: string;
  searchType: string;
  searchValue: string;
  dateAdded?: string;
  caseName?: string;
  caseNumber?: string;
}

interface CreateSubscriptionResponse {
  subscriptionId: string;
  userId: string;
  searchType: string;
  searchValue: string;
}

interface CreateArtefactInput {
  locationId: string;
  listTypeId: number;
  contentDate: string;
  sensitivity?: string;
  language?: string;
  displayFrom?: string;
  displayTo?: string;
  isFlatFile?: boolean;
  provenance?: string;
  caseNumber?: string;
  caseName?: string;
}

interface CreateArtefactResponse {
  artefactId: string;
  locationId: string;
  listTypeId: number;
}

async function callTestSupportApi<T>(method: "GET" | "POST" | "DELETE", endpoint: string, data?: unknown): Promise<T> {
  // Auth is optional — test-support routes have no auth middleware.
  // When Azure AD credentials are available (e.g. nightly workflow), a token is sent.
  // When credentials are absent (e.g. PR E2E against deployed env), requests proceed without auth.
  let token: string | null = null;
  try {
    token = await getApiAuthToken();
  } catch {
    // Credentials not configured — continue without auth
  }

  const url = `${API_BASE_URL}${endpoint}`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`API call failed: ${response.status} ${error}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

export async function createTestLocation(data: CreateLocationInput): Promise<CreateLocationResponse> {
  return callTestSupportApi<CreateLocationResponse>("POST", "/test-support/locations", data);
}

export async function deleteTestLocation(locationId: number): Promise<void> {
  return callTestSupportApi<void>("DELETE", `/test-support/locations/${locationId}`);
}

export async function createTestUser(data: CreateUserInput): Promise<CreateUserResponse> {
  return callTestSupportApi<CreateUserResponse>("POST", "/test-support/users", data);
}

export async function deleteTestUser(userId: string): Promise<void> {
  return callTestSupportApi<void>("DELETE", `/test-support/users/${userId}`);
}

export async function createTestSubscription(data: CreateSubscriptionInput): Promise<CreateSubscriptionResponse> {
  return callTestSupportApi<CreateSubscriptionResponse>("POST", "/test-support/subscriptions", data);
}

export async function createTestArtefact(data: CreateArtefactInput): Promise<CreateArtefactResponse> {
  return callTestSupportApi<CreateArtefactResponse>("POST", "/test-support/artefacts", data);
}

export async function getTestArtefacts(params?: { locationId?: string; provenance?: string }): Promise<unknown[]> {
  const queryParams = new URLSearchParams();
  if (params?.locationId) queryParams.append("locationId", params.locationId);
  if (params?.provenance) queryParams.append("provenance", params.provenance);
  const query = queryParams.toString();
  return callTestSupportApi<unknown[]>("GET", `/test-support/artefacts${query ? `?${query}` : ""}`);
}

export async function deleteTestArtefact(artefactId: string): Promise<void> {
  return callTestSupportApi<void>("DELETE", `/test-support/artefacts/${artefactId}`);
}

export async function deleteTestArtefacts(params: { locationId?: string; provenance?: string; artefactIds?: string[] }): Promise<{ deleted: number }> {
  return callTestSupportApi<{ deleted: number }>("DELETE", "/test-support/artefacts", params);
}

export async function getTestSubscriptions(params?: { userId?: string; searchType?: string; searchValue?: string }): Promise<unknown[]> {
  const queryParams = new URLSearchParams();
  if (params?.userId) queryParams.append("userId", params.userId);
  if (params?.searchType) queryParams.append("searchType", params.searchType);
  if (params?.searchValue) queryParams.append("searchValue", params.searchValue);
  const query = queryParams.toString();
  return callTestSupportApi<unknown[]>("GET", `/test-support/subscriptions${query ? `?${query}` : ""}`);
}

export async function deleteTestSubscriptions(params: { userId?: string; searchType?: string; searchValues?: string[] }): Promise<{ deleted: number }> {
  return callTestSupportApi<{ deleted: number }>("DELETE", "/test-support/subscriptions", params);
}

export async function getFirstTestLocation(): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", "/test-support/locations?first=true");
}

export async function deleteTestLocations(locationIds: number[]): Promise<{ deleted: number }> {
  return callTestSupportApi<{ deleted: number }>("DELETE", "/test-support/locations", { locationIds });
}

// Media Applications
interface CreateMediaApplicationInput {
  name: string;
  email: string;
  employer: string;
  status?: string;
  proofOfIdPath?: string | null;
}

export async function createTestMediaApplication(data: CreateMediaApplicationInput): Promise<unknown> {
  return callTestSupportApi<unknown>("POST", "/test-support/media-applications", data);
}

export async function getTestMediaApplication(id: string): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", `/test-support/media-applications/${id}`);
}

export async function getTestMediaApplicationByEmail(email: string): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", `/test-support/media-applications?email=${encodeURIComponent(email)}`);
}

export async function deleteTestMediaApplication(id: string): Promise<void> {
  return callTestSupportApi<void>("DELETE", `/test-support/media-applications/${id}`);
}

export interface ProofOfIdFileInfo {
  exists: boolean;
  blobName?: string;
  sizeBytes?: number;
}

// The ID proof lives in the FILES blob container under the key recorded on the application
export async function checkTestMediaApplicationProofOfId(id: string): Promise<ProofOfIdFileInfo> {
  return callTestSupportApi<ProofOfIdFileInfo>("GET", `/test-support/media-applications/${id}/proof-of-id`);
}

export async function deleteTestMediaApplicationProofOfId(id: string): Promise<void> {
  return callTestSupportApi<void>("DELETE", `/test-support/media-applications/${id}/proof-of-id`);
}

// Reference Data
export async function getFirstRegion(): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", "/test-support/regions?first=true");
}

export async function getFirstSubJurisdiction(): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", "/test-support/sub-jurisdictions?first=true");
}

export async function getListType(id: number): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", `/test-support/list-types?id=${id}`);
}

export async function getListTypeByName(name: string): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", `/test-support/list-types?name=${encodeURIComponent(name)}`);
}

// The upload pages label each list type option shortenedFriendlyName || friendlyName || name
export async function getListTypeOptionLabel(name: string): Promise<string> {
  const listType = (await getListTypeByName(name)) as ListTypeRecord;
  return listType.shortenedFriendlyName || listType.friendlyName || listType.name;
}

interface ListSearchConfig {
  listTypeName: string;
  caseNumberFieldName: string;
  caseNameFieldName: string;
}

export async function getListSearchConfig(listTypeName: string): Promise<ListSearchConfig> {
  try {
    return await callTestSupportApi<ListSearchConfig>("GET", `/test-support/list-search-config?listTypeName=${encodeURIComponent(listTypeName)}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${listTypeName} has no list search config, so ingestion will not extract case search data. ` +
        `Global setup should have created it through ensureListSearchConfig(). (${message})`
    );
  }
}

// Creates the config only where the environment has none (e.g. a fresh PR preview database); an existing config is never changed
export async function ensureListSearchConfig(config: ListSearchConfig): Promise<ListSearchConfig> {
  return callTestSupportApi<ListSearchConfig>("POST", "/test-support/list-search-config", config);
}

export async function getFirstListType(): Promise<unknown> {
  return callTestSupportApi<unknown>("GET", "/test-support/list-types?first=true");
}

// Health check
interface HealthCheckResponse {
  status: string;
  database: string;
  migrations: string;
  error?: string;
}

export async function checkTestSupportHealth(): Promise<HealthCheckResponse> {
  const url = `${API_BASE_URL}/test-support/health`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Health check failed: ${response.status}`);
  }
  return response.json();
}

// Jurisdictions
interface JurisdictionInput {
  jurisdictionId: number;
  name: string;
  welshName?: string;
}

export async function seedJurisdictions(jurisdictions: JurisdictionInput[]): Promise<{ seeded: number }> {
  return callTestSupportApi<{ seeded: number }>("POST", "/test-support/jurisdictions", { jurisdictions });
}

export async function getJurisdictions(): Promise<unknown[]> {
  return callTestSupportApi<unknown[]>("GET", "/test-support/jurisdictions");
}

interface CreatedJurisdiction {
  jurisdictionId: number;
  name: string;
  welshName: string;
}

// Assigns the next id like the Create Jurisdiction page, so a test can never overwrite an existing jurisdiction
export async function createTestJurisdiction(data: { name: string; welshName: string }): Promise<CreatedJurisdiction> {
  return callTestSupportApi<CreatedJurisdiction>("POST", "/test-support/jurisdiction", data);
}

// Sub-jurisdictions
interface SubJurisdictionInput {
  subJurisdictionId: number;
  name: string;
  welshName?: string;
  jurisdictionId: number;
}

export async function seedSubJurisdictions(subJurisdictions: SubJurisdictionInput[]): Promise<{ seeded: number }> {
  return callTestSupportApi<{ seeded: number }>("POST", "/test-support/sub-jurisdictions", { subJurisdictions });
}

export async function getSubJurisdictions(): Promise<unknown[]> {
  return callTestSupportApi<unknown[]>("GET", "/test-support/sub-jurisdictions");
}

// Regions
interface RegionInput {
  regionId: number;
  name: string;
  welshName?: string;
}

export async function seedRegions(regions: RegionInput[]): Promise<{ seeded: number }> {
  return callTestSupportApi<{ seeded: number }>("POST", "/test-support/regions", { regions });
}

export async function getRegions(): Promise<unknown[]> {
  return callTestSupportApi<unknown[]>("GET", "/test-support/regions");
}

// List types
interface ListTypeInput {
  name: string;
  friendlyName?: string;
  welshFriendlyName?: string;
  shortenedFriendlyName?: string;
  url?: string;
  defaultSensitivity?: string;
  provenance?: string;
  isNonStrategic?: boolean;
}

export async function seedListTypes(listTypes: ListTypeInput[], linkAllSubJurisdictions = false): Promise<{ seeded: number }> {
  return callTestSupportApi<{ seeded: number }>("POST", "/test-support/list-types", {
    listTypes,
    linkAllSubJurisdictions
  });
}

export async function getListTypes(): Promise<unknown[]> {
  return callTestSupportApi<unknown[]>("GET", "/test-support/list-types");
}

// Locations
export async function getTestLocations(): Promise<unknown[]> {
  return callTestSupportApi<unknown[]>("GET", "/test-support/locations");
}

// Artefacts - get all for state tracking
export async function getAllTestArtefacts(): Promise<{ artefactId: string }[]> {
  return callTestSupportApi<{ artefactId: string }[]>("GET", "/test-support/artefacts");
}

// Bulk location seeding with relationships by name
interface SeedLocationInput {
  locationId: number;
  locationName: string;
  welshLocationName?: string;
  email?: string;
  contactNo?: string;
  subJurisdictionNames?: string[];
  regionNames?: string[];
}

export async function seedLocationsFromCsv(locations: SeedLocationInput[]): Promise<{ seeded: number }> {
  return callTestSupportApi<{ seeded: number }>("POST", "/test-support/seed-locations", { locations });
}

// Verification helpers
export async function getLocationsWithRelationships(): Promise<unknown[]> {
  return callTestSupportApi<unknown[]>("GET", "/test-support/locations?includeRelationships=true");
}

export async function getArtefactsByLocation(locationId: string): Promise<unknown[]> {
  return callTestSupportApi<unknown[]>("GET", `/test-support/artefacts?locationId=${locationId}`);
}

// Cleanup by prefix
interface CleanupResponse {
  prefix: string;
  deleted: number;
  details: {
    artefacts: number;
    subscriptions: number;
    users: number;
    locations: number;
    listTypes: number;
    mediaApplications: number;
    thirdPartyUsers: number;
    subJurisdictions: number;
    jurisdictions: number;
    regions: number;
  };
  failures: { step: string; error: string }[];
}

interface StaleCleanupResponse {
  olderThan: string;
  deleted: number;
  runs: CleanupResponse[];
}

export async function cleanupTestDataByPrefix(prefix: string): Promise<CleanupResponse> {
  return callTestSupportApi<CleanupResponse>("DELETE", "/test-support/cleanup", { prefix });
}

export async function cleanupStaleTestRuns(olderThanMinutes: number): Promise<StaleCleanupResponse> {
  return callTestSupportApi<StaleCleanupResponse>("DELETE", "/test-support/cleanup-stale", { olderThanMinutes });
}

// Create list type and return the created record with ID
interface CreateListTypeInput {
  name: string;
  friendlyName: string;
  welshFriendlyName?: string;
  url?: string;
  defaultSensitivity?: string;
  provenance?: string;
  isNonStrategic?: boolean;
}

interface ListTypeRecord {
  listTypeId: number;
  id: number;
  listTypeName: string;
  name: string;
  friendlyName: string;
  shortenedFriendlyName?: string | null;
  welshFriendlyName: string;
  url: string;
  defaultSensitivity: string;
  allowedProvenance: string;
  isNonStrategic: boolean;
}

// Notifications
export interface NotificationRecord {
  notificationId: string;
  subscriptionId: string;
  userId: string;
  publicationId: string;
  govNotifyId: string | null;
  status: string;
  errorMessage: string | null;
  createdAt: string;
  sentAt: string | null;
}

export async function getNotificationsByPublicationId(publicationId: string): Promise<NotificationRecord[]> {
  return callTestSupportApi<NotificationRecord[]>("GET", `/test-support/notifications?publicationId=${publicationId}`);
}

export async function getNotificationsBySubscriptionId(subscriptionId: string): Promise<NotificationRecord[]> {
  return callTestSupportApi<NotificationRecord[]>("GET", `/test-support/notifications?subscriptionId=${subscriptionId}`);
}

export async function deleteTestNotifications(params: { publicationIds?: string[]; subscriptionIds?: string[] }): Promise<{ deleted: number }> {
  return callTestSupportApi<{ deleted: number }>("DELETE", "/test-support/notifications", params);
}

// Batch delete users
export async function deleteTestUsers(userIds: string[]): Promise<{ deleted: number }> {
  return callTestSupportApi<{ deleted: number }>("DELETE", "/test-support/users", { userIds });
}

// Flat file management for deployed environment testing
interface UploadFlatFileInput {
  artefactId: string;
  content: Buffer | Uint8Array;
  extension?: string;
  sourceArtefactId?: string;
}

interface UploadFlatFileResponse {
  artefactId: string;
  filename: string;
  size: number;
}

export async function uploadTestFlatFile(input: UploadFlatFileInput): Promise<UploadFlatFileResponse> {
  const base64Content = Buffer.from(input.content).toString("base64");
  return callTestSupportApi<UploadFlatFileResponse>("POST", "/test-support/flat-files", {
    artefactId: input.artefactId,
    content: base64Content,
    extension: input.extension || ".pdf",
    sourceArtefactId: input.sourceArtefactId
  });
}

export async function deleteTestFlatFile(artefactId: string): Promise<{ deleted: boolean }> {
  return callTestSupportApi<{ deleted: boolean }>("DELETE", "/test-support/flat-files", { artefactId });
}

export interface FlatFileInfo {
  exists: boolean;
  artefactId: string;
  filename?: string;
  sizeBytes?: number;
  createdAt?: string;
}

// Checks the PUBLICATIONS container, where generated PDFs and Excel files are stored
export async function checkFlatFileExists(artefactId: string, extension = ".pdf"): Promise<FlatFileInfo> {
  return callTestSupportApi<FlatFileInfo>(
    "GET",
    `/test-support/flat-files?artefactId=${encodeURIComponent(artefactId)}&extension=${encodeURIComponent(extension)}`
  );
}

export async function uploadTestFlatFileToWeb(input: UploadFlatFileInput): Promise<UploadFlatFileResponse> {
  const base64Content = Buffer.from(input.content).toString("base64");
  return callTestSupportApi<UploadFlatFileResponse>("POST", "/test-support/flat-files", {
    artefactId: input.artefactId,
    content: base64Content,
    extension: input.extension || ".pdf",
    sourceArtefactId: input.sourceArtefactId
  });
}

export async function getLatestArtefactByLocationAndListType(locationId: number, listTypeId: number) {
  const artefacts = (await getTestArtefacts({ locationId: locationId.toString() })) as {
    artefactId: string;
    listTypeId: number;
    lastReceivedDate: string;
  }[];

  const matching = artefacts
    .filter((a) => a.listTypeId === listTypeId)
    .sort((a, b) => new Date(b.lastReceivedDate).getTime() - new Date(a.lastReceivedDate).getTime());

  return matching[0] ?? null;
}

export async function deleteTestFlatFileFromWeb(artefactId: string): Promise<{ deleted: boolean }> {
  return callTestSupportApi<{ deleted: boolean }>("DELETE", "/test-support/flat-files", { artefactId });
}

export async function createOrGetListType(input: CreateListTypeInput): Promise<ListTypeRecord> {
  // First try to find existing list type by name
  try {
    const existing = (await getListTypeByName(input.name)) as ListTypeRecord;
    if (existing?.id) {
      // Map 'id' to 'listTypeId' for backwards compatibility
      return { ...existing, listTypeId: existing.id };
    }
  } catch {
    // Not found, will create
  }

  // Create new list type
  const result = await seedListTypes(
    [
      {
        name: input.name,
        friendlyName: input.friendlyName,
        welshFriendlyName: input.welshFriendlyName || input.friendlyName,
        url: input.url || "",
        defaultSensitivity: input.defaultSensitivity || "Public",
        provenance: input.provenance || "MANUAL_UPLOAD",
        isNonStrategic: input.isNonStrategic ?? false
      }
    ],
    true
  );

  if (result.seeded === 0) {
    throw new Error(`Failed to create list type: ${input.name}`);
  }

  // Fetch the created list type to get its ID
  const created = (await getListTypeByName(input.name)) as ListTypeRecord;
  // Map 'id' to 'listTypeId' for backwards compatibility
  return { ...created, listTypeId: created.id };
}

// Third Party Users
interface CreateThirdPartyUserInput {
  name: string;
  status?: "PENDING" | "ACTIVE" | "SUSPENDED";
}

interface ThirdPartyUserRecord {
  id: string;
  name: string;
  status: string;
  createdAt: string;
}

interface ThirdPartyUserWithSubscriptions extends ThirdPartyUserRecord {
  subscriptions: Array<{
    id: string;
    listType: string;
    sensitivity: string;
  }>;
}

export async function createTestThirdPartyUser(data: CreateThirdPartyUserInput): Promise<ThirdPartyUserRecord> {
  return callTestSupportApi<ThirdPartyUserRecord>("POST", "/test-support/third-party-users", data);
}

export async function getTestThirdPartyUsers(): Promise<ThirdPartyUserRecord[]> {
  return callTestSupportApi<ThirdPartyUserRecord[]>("GET", "/test-support/third-party-users");
}

export async function getTestThirdPartyUser(id: string): Promise<ThirdPartyUserWithSubscriptions> {
  return callTestSupportApi<ThirdPartyUserWithSubscriptions>("GET", `/test-support/third-party-users/${id}`);
}

export async function deleteTestThirdPartyUser(id: string): Promise<void> {
  return callTestSupportApi<void>("DELETE", `/test-support/third-party-users/${id}`);
}

export async function deleteTestThirdPartyUsers(ids: string[]): Promise<{ deleted: number }> {
  return callTestSupportApi<{ deleted: number }>("DELETE", "/test-support/third-party-users", { ids });
}

export async function findTestThirdPartyUserByName(name: string): Promise<ThirdPartyUserRecord | null> {
  const users = await getTestThirdPartyUsers();
  return (users.find((u) => u.name === name) as ThirdPartyUserRecord) || null;
}

// Migration (#1483, #1492): the users a fixture migration created or a reverse spec seeded, and the runs the given admin
// started since startedAfter. With an area, only that area's runs and users go, so the forward and reverse specs never
// delete each other's run in progress.
export async function deleteMigrationTestData(
  startedByEmail: string,
  startedAfter: Date,
  area?: MigrationArea
): Promise<{ deletedUsers: number; deletedRuns: number }> {
  return callTestSupportApi<{ deletedUsers: number; deletedRuns: number }>("DELETE", "/test-support/migration-runs", {
    startedByEmail,
    startedAfter: startedAfter.toISOString(),
    ...(area ? { area } : {})
  });
}

// Reverse migration (#1492): an AI CaTH user with its dates, list types and subscriptions, all in one call
export async function seedReverseMigrationUser(user: ReverseSeedUser): Promise<string> {
  const { subscriptions, ...input } = user;
  const created = await createTestUser(input);
  for (const subscription of subscriptions) {
    await createTestSubscription({ ...subscription, userId: created.userId });
  }
  return created.userId;
}

// The fixture OG CaTH target lives in the web process, so these call the web app, not the API. The route is a 404
// unless the target is the fixture, so getMigrationFixtureTarget throws before a spec could write to real OG CaTH.
export async function getMigrationFixtureTarget(request: APIRequestContext): Promise<FixtureTargetState> {
  const response = await request.get("/test-support/migration-fixture-target");
  const body = response.ok() ? ((await response.json()) as FixtureTargetState) : undefined;
  if (body?.target !== "fixture") {
    throw new Error(`The reverse migration target is not the fixture (HTTP ${response.status()}); refusing to write to OG CaTH`);
  }
  return body;
}

// Gives the signed-in admin an OG CaTH account in the fixture, as an SSO SYSTEM_ADMIN, as signing in to OG CaTH would.
// A reverse run needs it as the requester of PI_AAD creates. Call it with a signed-in page's request, which carries
// the session the route reads the admin from.
export async function seedMigrationFixtureAdmin(request: APIRequestContext): Promise<string> {
  const response = await request.post("/test-support/migration-fixture-target");
  if (response.status() !== 201) {
    throw new Error(`Could not seed the admin into the fixture OG CaTH target (HTTP ${response.status()})`);
  }
  return ((await response.json()) as { userId: string }).userId;
}

export async function resetMigrationFixtureTarget(request: APIRequestContext): Promise<void> {
  const response = await request.delete("/test-support/migration-fixture-target");
  if (!response.ok()) {
    throw new Error(`Could not reset the fixture OG CaTH target (HTTP ${response.status()})`);
  }
}

// Outside a test (global teardown): reset the fixture if this web app has one, and do nothing if it does not
export async function resetMigrationFixtureTargetIfActive(baseURL: string): Promise<boolean> {
  const context = await request.newContext({ baseURL, ignoreHTTPSErrors: true });
  try {
    const response = await context.delete("/test-support/migration-fixture-target");
    return response.ok();
  } finally {
    await context.dispose();
  }
}

// Both migration specs share the admin and the global migration lock, so each waits for any run to finish first
export async function waitForNoActiveMigration(page: Page, path = "/migration-users", timeout = 120_000): Promise<void> {
  await expect(async () => {
    await page.goto(path);
    await expect(page.locator("#active-run")).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout });
}

export type MigrationArea = "USERS" | "REVERSE_USERS";

export interface ReverseSeedUser extends CreateUserInput {
  subscriptions: Omit<CreateSubscriptionInput, "userId">[];
}

export interface FixtureTargetUser {
  userId: string;
  userProvenance: string;
  provenanceUserId: string;
  email: string;
  roles: string;
  forenames?: string;
  surname?: string;
  createdDate: string;
  lastVerifiedDate: string;
  lastSignedInDate: string;
  subscriptions: { id: string; channel: string; searchType: string; searchValue: string; caseNumber?: string; caseName?: string; locationName?: string }[];
  subscriptionListType?: { listType: string[]; listLanguage: string[] };
}

export interface FixtureTargetState {
  target: "fixture";
  users: FixtureTargetUser[];
}
