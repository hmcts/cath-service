import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurePipListTypes, createPipSubscription, createPiUser, type PiUserCreate, updatePiUserDates } from "./account-writes.js";
import { getCachedAccessToken } from "./token-cache.js";

vi.mock("./token-cache.js", () => ({
  getCachedAccessToken: vi.fn()
}));

const ENV = {
  // .invalid never resolves, so no test can reach a real PIP even if a fetch mock were missing
  PIP_ACCOUNT_MANAGEMENT_URL: "https://pip-account-management.invalid",
  PIP_ACCOUNT_MANAGEMENT_SCOPE: "api://account-management-app-id",
  AZURE_TENANT_ID: "tenant-id",
  PIP_API_CLIENT_ID: "client-id",
  PIP_API_CLIENT_SECRET: "client-secret"
};

const OG_USER_ID = "0b4f6c3e-5d2a-4a8b-9c1d-2e3f4a5b6c7d";
const ADMIN_OG_ID = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const USER: PiUserCreate = {
  userProvenance: "PI_AAD",
  provenanceUserId: "b2c-123",
  email: "person@example.com",
  roles: "VERIFIED",
  forenames: "Pat",
  surname: "Person"
};
const SUBSCRIPTION = {
  channel: "EMAIL" as const,
  searchType: "LOCATION_ID",
  searchValue: "1",
  userId: OG_USER_ID,
  locationName: "Oxford Combined Court Centre"
};

function jsonResponse(body: unknown, status = 201, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

function textResponse(body: string, status: number) {
  return new Response(body, { status });
}

function sent(call = 0) {
  const [url, init] = vi.mocked(fetch).mock.calls[call] as [URL, RequestInit];
  return { url: url.toString(), method: init.method, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
}

const timeout = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });

describe("account writes", () => {
  const originalEnv = process.env;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, ...ENV };
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected real fetch"));
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "token", accessToken: "access-token" });
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe("createPiUser", () => {
    it("should POST one user to /account/add/pi with the bearer token and the requester, and return the created ID", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ CREATED_ACCOUNTS: [OG_USER_ID], ERRORED_ACCOUNTS: [] }));

      // Act
      const result = await createPiUser(USER, { requesterId: ADMIN_OG_ID });

      // Assert
      expect(result).toEqual({ kind: "created", userId: OG_USER_ID });
      const request = sent();
      expect(request.url).toBe("https://pip-account-management.invalid/account/add/pi");
      expect(request.method).toBe("POST");
      expect(request.headers).toMatchObject({ Authorization: "Bearer access-token", "x-requester-id": ADMIN_OG_ID, "Content-Type": "application/json" });
      expect(request.body).toEqual([USER]);
    });

    it("should send no requester header when none is given, as for CFT IDAM and Crime IDAM users", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ CREATED_ACCOUNTS: [OG_USER_ID], ERRORED_ACCOUNTS: [] }));

      // Act
      await createPiUser({ ...USER, userProvenance: "CFT_IDAM" }, {});

      // Assert
      expect(sent().headers).not.toHaveProperty("x-requester-id");
    });

    it("should keep only ERRORED_ACCOUNTS' fixed-text messages, never the echoed email or names", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(
        jsonResponse({
          CREATED_ACCOUNTS: [],
          ERRORED_ACCOUNTS: [{ ...USER, errorMessages: ["Invalid email provided. Should not be null, empty or badly formed.", 7] }]
        })
      );

      // Act
      const result = await createPiUser(USER, { requesterId: ADMIN_OG_ID });

      // Assert
      expect(result).toEqual({ kind: "rejected", errorMessages: ["Invalid email provided. Should not be null, empty or badly formed."] });
      expect(JSON.stringify(result)).not.toContain("person@example.com");
    });

    it("should read an errored entry with no messages as a rejection with none", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ CREATED_ACCOUNTS: [], ERRORED_ACCOUNTS: [{ email: "person@example.com" }] }));

      // Act & Assert
      expect(await createPiUser(USER, {})).toEqual({ kind: "rejected", errorMessages: [] });
    });

    it.each([
      { name: "no lists", body: {} },
      { name: "two created IDs", body: { CREATED_ACCOUNTS: [OG_USER_ID, ADMIN_OG_ID], ERRORED_ACCOUNTS: [] } },
      { name: "an ID that is not a UUID", body: { CREATED_ACCOUNTS: ["not-a-uuid"], ERRORED_ACCOUNTS: [] } },
      { name: "a body that is not an object", body: "created" }
    ])("should treat a 201 with $name as an unexpected response, logging no body", async ({ body }) => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse(body));

      // Act
      const result = await createPiUser(USER, {});

      // Assert
      expect(result).toEqual({ kind: "unexpected-response", status: 201 });
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).toContain("path=/account/add/pi reason=invalid-body");
    });

    it("should read a 404 as the requester not being in OG CaTH", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ message: "User with supplied user id could not be found" }, 404));

      // Act & Assert
      expect(await createPiUser(USER, { requesterId: ADMIN_OG_ID })).toEqual({ kind: "requester-not-found" });
    });

    it("should read a 404 with no requester as an unexpected response", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({}, 404));

      // Act & Assert
      expect(await createPiUser({ ...USER, userProvenance: "CFT_IDAM" }, {})).toEqual({ kind: "unexpected-response", status: 404 });
    });

    it.each([401, 403])("should return unauthorised for a %s", async (status) => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({}, status));

      // Act & Assert
      expect(await createPiUser(USER, { requesterId: ADMIN_OG_ID })).toEqual({ kind: "unauthorised", status });
    });

    it("should return an unexpected response for a 400 without reading its body", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ echoed: "person@example.com" }, 400));

      // Act
      const result = await createPiUser(USER, {});

      // Assert
      expect(result).toEqual({ kind: "unexpected-response", status: 400 });
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("person@example.com");
    });

    it.each([
      { name: "a timeout", answer: () => Promise.reject(timeout()), reason: "timeout" },
      { name: "a network error", answer: () => Promise.reject(new TypeError("fetch failed")), reason: "network-error" },
      { name: "a 5xx", answer: () => Promise.resolve(jsonResponse({}, 503)), reason: "server-error" }
    ])("should never retry a create after $name, because PIP may have created the account", async ({ answer, reason }) => {
      // Arrange
      vi.mocked(fetch).mockImplementation(answer);

      // Act
      const result = await createPiUser(USER, {});

      // Assert
      expect(result).toEqual({ kind: "unavailable", reason });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("should retry a 429 after its Retry-After, because PIP refused it before doing anything", async () => {
      // Arrange
      vi.useFakeTimers();
      vi.mocked(fetch)
        .mockResolvedValueOnce(jsonResponse({}, 429, { "Retry-After": "2" }))
        .mockResolvedValueOnce(jsonResponse({ CREATED_ACCOUNTS: [OG_USER_ID], ERRORED_ACCOUNTS: [] }));

      // Act
      const pending = createPiUser(USER, {});
      await vi.advanceTimersByTimeAsync(1_999);
      const callsBeforeRetryAfter = vi.mocked(fetch).mock.calls.length;
      await vi.advanceTimersByTimeAsync(1);

      // Assert
      expect(await pending).toEqual({ kind: "created", userId: OG_USER_ID });
      expect(callsBeforeRetryAfter).toBe(1);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("should allow the create 15 seconds", async () => {
      // Arrange
      const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
      vi.mocked(fetch).mockResolvedValue(jsonResponse({ CREATED_ACCOUNTS: [OG_USER_ID], ERRORED_ACCOUNTS: [] }));

      // Act
      await createPiUser(USER, {});

      // Assert
      expect(timeoutSpy).toHaveBeenCalledWith(15_000);
    });

    it("should log the host, path template and status only, never a requester, email or body", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(jsonResponse({}, 403));

      // Act
      await createPiUser(USER, { requesterId: ADMIN_OG_ID });

      // Assert
      const logged = JSON.stringify(consoleErrorSpy.mock.calls);
      expect(logged).toContain("host=pip-account-management.invalid method=POST path=/account/add/pi reason=http-status-403");
      expect(logged).not.toMatch(/9a8b7c6d|person@example.com|b2c-123/);
    });

    it("should send nothing when not configured", async () => {
      // Arrange
      delete process.env.PIP_ACCOUNT_MANAGEMENT_URL;

      // Act & Assert
      expect(await createPiUser(USER, {})).toEqual({ kind: "not-configured" });
      expect(fetch).not.toHaveBeenCalled();
    });

    it("should send nothing when no token can be obtained", async () => {
      // Arrange
      vi.mocked(getCachedAccessToken).mockResolvedValue({ kind: "network-error" } as never);

      // Act & Assert
      expect(await createPiUser(USER, {})).toEqual({ kind: "unavailable", reason: "token-failure" });
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe("updatePiUserDates", () => {
    it("should PUT both dates, as whole UTC seconds, to the encoded provenance path, with no requester", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse("Account with provenance CFT_IDAM has been updated", 200));

      // Act
      const result = await updatePiUserDates("CFT_IDAM", "cft/1 2", {
        lastSignedInDate: new Date("2001-01-20T09:00:00.789Z"),
        lastVerifiedDate: new Date("2001-01-02T08:00:00.123Z")
      });

      // Assert
      expect(result).toEqual({ kind: "written" });
      const request = sent();
      expect(request.method).toBe("PUT");
      expect(request.url).toBe("https://pip-account-management.invalid/account/provenance/CFT_IDAM/cft%2F1%202");
      expect(request.body).toEqual({ lastSignedInDate: "2001-01-20T09:00:00Z", lastVerifiedDate: "2001-01-02T08:00:00Z" });
      expect(request.headers).not.toHaveProperty("x-requester-id");
    });

    it("should send only the dates given", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse("updated", 200));

      // Act
      await updatePiUserDates("PI_AAD", "aad-1", { lastVerifiedDate: new Date("2001-01-02T08:00:00Z") });

      // Assert
      expect(sent().body).toEqual({ lastVerifiedDate: "2001-01-02T08:00:00Z" });
    });

    it("should read a 404 as the OG CaTH user being gone", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse("not found", 404));

      // Act & Assert
      expect(await updatePiUserDates("CFT_IDAM", "cft-1", { lastSignedInDate: new Date() })).toEqual({ kind: "not-found" });
    });

    it("should log the path template, never the provenance ID", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse("bad", 400));

      // Act
      const result = await updatePiUserDates("CFT_IDAM", "cft-secret-id", { lastSignedInDate: new Date() });

      // Assert
      expect(result).toEqual({ kind: "unexpected-response", status: 400 });
      const logged = JSON.stringify(consoleErrorSpy.mock.calls);
      expect(logged).toContain("path=/account/provenance/{userProvenance}/{provenanceUserId} reason=http-status-400");
      expect(logged).not.toContain("cft-secret-id");
    });

    it("should retry a 5xx, because setting the date again is safe, and give up after three attempts", async () => {
      // Arrange
      vi.useFakeTimers();
      vi.mocked(fetch).mockImplementation(async () => jsonResponse({}, 502));

      // Act
      const pending = updatePiUserDates("CFT_IDAM", "cft-1", { lastSignedInDate: new Date() });
      await vi.runAllTimersAsync();

      // Assert
      expect(await pending).toEqual({ kind: "unavailable", reason: "server-error" });
      expect(fetch).toHaveBeenCalledTimes(3);
    });
  });

  describe("createPipSubscription", () => {
    it("should POST the subscription with its own user as the requester", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse(`Subscription created with the id x for user ${OG_USER_ID}`, 201));

      // Act
      const result = await createPipSubscription(SUBSCRIPTION);

      // Assert
      expect(result).toEqual({ kind: "written" });
      const request = sent();
      expect(request.url).toBe("https://pip-account-management.invalid/subscription");
      expect(request.method).toBe("POST");
      expect(request.headers).toMatchObject({ "x-requester-id": OG_USER_ID });
      expect(request.body).toEqual(SUBSCRIPTION);
    });

    it("should retry a timeout, because PIP replaces a same-key subscription", async () => {
      // Arrange
      vi.useFakeTimers();
      vi.mocked(fetch).mockRejectedValueOnce(timeout()).mockResolvedValueOnce(textResponse("created", 201));

      // Act
      const pending = createPipSubscription(SUBSCRIPTION);
      await vi.runAllTimersAsync();

      // Assert
      expect(await pending).toEqual({ kind: "written" });
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it.each([
      { status: 403, expected: { kind: "unauthorised", status: 403 } },
      { status: 404, expected: { kind: "not-found" } },
      { status: 400, expected: { kind: "unexpected-response", status: 400 } },
      { status: 200, expected: { kind: "unexpected-response", status: 200 } }
    ])("should map a $status", async ({ status, expected }) => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse("", status));

      // Act & Assert
      expect(await createPipSubscription(SUBSCRIPTION)).toEqual(expected);
    });
  });

  describe("configurePipListTypes", () => {
    it("should PUT the whole set with the user in the path, the body and the requester header", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse("Location list Type successfully updated", 200));

      // Act
      const result = await configurePipListTypes(OG_USER_ID, { listType: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });

      // Assert
      expect(result).toEqual({ kind: "written" });
      const request = sent();
      expect(request.url).toBe(`https://pip-account-management.invalid/subscription/configure-list-types/${OG_USER_ID}`);
      expect(request.method).toBe("PUT");
      expect(request.headers).toMatchObject({ "x-requester-id": OG_USER_ID });
      expect(request.body).toEqual({ userId: OG_USER_ID, listType: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"], listLanguage: ["ENGLISH"] });
    });

    it("should read a 404 as the OG CaTH user being gone", async () => {
      // Arrange
      vi.mocked(fetch).mockResolvedValue(textResponse("", 404));

      // Act & Assert
      expect(await configurePipListTypes(OG_USER_ID, { listType: [], listLanguage: [] })).toEqual({ kind: "not-found" });
    });
  });
});
