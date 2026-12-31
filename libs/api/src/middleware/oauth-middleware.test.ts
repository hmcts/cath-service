import type { NextFunction, Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock jsonwebtoken
vi.mock("jsonwebtoken", () => ({
  default: {
    decode: vi.fn(),
    verify: vi.fn()
  }
}));

// Mock jwks-rsa
vi.mock("jwks-rsa", () => ({
  default: vi.fn()
}));

describe("authenticateApi", () => {
  const mockRequest = (authHeader?: string) =>
    ({
      headers: {
        authorization: authHeader
      }
    }) as Request;

  const mockResponse = () => {
    const res = {} as Response;
    res.status = vi.fn().mockReturnValue(res);
    res.json = vi.fn().mockReturnValue(res);
    return res;
  };

  const mockNext = vi.fn() as NextFunction;

  const mockVerifiedToken = async (claims: { appid: string; roles: string[] }) => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");
    vi.mocked(jwt.default.decode).mockReturnValue({ header: { kid: "test-key-id" }, payload: claims } as any);
    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => callback(null, { getPublicKey: () => "test-public-key" }))
    } as any);
    vi.mocked(jwt.default.verify).mockImplementation((_token, _key, _options, callback: any) => callback(null, claims));
  };

  // The middleware caches its JWKS client per tenant, so each test needs a fresh module.
  let authenticateApi: typeof import("./oauth-middleware.js").authenticateApi;
  let API_ROLE: typeof import("./oauth-middleware.js").API_ROLE;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    ({ authenticateApi, API_ROLE } = await import("./oauth-middleware.js"));
    process.env.AZURE_TENANT_ID = "test-tenant-id";
    process.env.CATH_SERVICE_API_CLIENT_ID = "test-client-id";
  });

  afterEach(() => {
    delete process.env.AZURE_TENANT_ID;
    delete process.env.CATH_SERVICE_API_CLIENT_ID;
  });

  it("should reject request without Authorization header", async () => {
    const req = mockRequest();
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 401,
      message: "Access denied due to invalid OAuth information"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should reject request with invalid Authorization header format", async () => {
    const req = mockRequest("InvalidFormat token123");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 401,
      message: "Access denied due to invalid OAuth information"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should reject request with invalid token when Azure config is missing", async () => {
    delete process.env.AZURE_TENANT_ID;
    delete process.env.CATH_SERVICE_API_CLIENT_ID;

    const req = mockRequest("Bearer invalid-token");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 401,
      message: "Access denied due to invalid OAuth information"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should reuse one JWKS client across requests for the same tenant", async () => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");

    vi.mocked(jwt.default.decode).mockReturnValue({ header: { kid: "test-key-id" }, payload: {} } as any);
    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => {
        callback(null, { getPublicKey: () => "test-public-key" });
      })
    } as any);
    vi.mocked(jwt.default.verify).mockImplementation((_token, _key, _options, callback: any) => {
      callback(null, { appid: "test-app-id", roles: ["api.publisher.user"] });
    });

    const middleware = authenticateApi();
    await middleware(mockRequest("Bearer first-token"), mockResponse(), mockNext);
    await middleware(mockRequest("Bearer second-token"), mockResponse(), mockNext);

    expect(jwksClient.default).toHaveBeenCalledTimes(1);
    expect(mockNext).toHaveBeenCalledTimes(2);
  });

  it("should authenticate successfully with valid token and required role", async () => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");

    // Mock JWT decode
    vi.mocked(jwt.default.decode).mockReturnValue({
      header: { kid: "test-key-id" },
      payload: {
        appid: "test-app-id",
        roles: ["api.publisher.user"]
      }
    } as any);

    // Mock JWKS client
    const mockGetSigningKey = vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => {
      callback(null, {
        getPublicKey: () => "test-public-key"
      });
    });

    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: mockGetSigningKey
    } as any);

    // Mock JWT verify
    vi.mocked(jwt.default.verify).mockImplementation((_token, _key, _options, callback: any) => {
      callback(null, {
        appid: "test-app-id",
        roles: ["api.publisher.user"]
      });
    });

    const req = mockRequest("Bearer valid-token-with-role");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect((req as any).apiUser).toEqual({
      appId: "test-app-id",
      roles: ["api.publisher.user"]
    });
  });

  it("should reject request when token is valid but missing required role", async () => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");

    // Mock JWT decode
    vi.mocked(jwt.default.decode).mockReturnValue({
      header: { kid: "test-key-id" },
      payload: {
        appid: "test-app-id",
        roles: ["some.other.role"]
      }
    } as any);

    // Mock JWKS client
    const mockGetSigningKey = vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => {
      callback(null, {
        getPublicKey: () => "test-public-key"
      });
    });

    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: mockGetSigningKey
    } as any);

    // Mock JWT verify
    vi.mocked(jwt.default.verify).mockImplementation((_token, _key, _options, callback: any) => {
      callback(null, {
        appid: "test-app-id",
        roles: ["some.other.role"]
      });
    });

    const req = mockRequest("Bearer valid-token-without-role");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 403,
      message: "Insufficient permissions. Required role: api.publisher.user"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should reject a publisher-only token when the B2C role is required", async () => {
    // Arrange
    await mockVerifiedToken({ appid: "test-app-id", roles: ["api.publisher.user"] });
    const req = mockRequest("Bearer publisher-token");
    const res = mockResponse();
    const middleware = authenticateApi(API_ROLE.B2C);

    // Act
    await middleware(req, res, mockNext);

    // Assert
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 403,
      message: "Insufficient permissions. Required role: api.request.b2c"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should authenticate a token holding the B2C role when the B2C role is required", async () => {
    // Arrange
    await mockVerifiedToken({ appid: "test-app-id", roles: ["api.request.b2c"] });
    const req = mockRequest("Bearer b2c-token");
    const res = mockResponse();
    const middleware = authenticateApi(API_ROLE.B2C);

    // Act
    await middleware(req, res, mockNext);

    // Assert
    expect(mockNext).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
    expect((req as any).apiUser).toEqual({ appId: "test-app-id", roles: ["api.request.b2c"] });
  });

  it("should fall back to the azp claim when appid is absent", async () => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");

    // Mock JWT decode
    vi.mocked(jwt.default.decode).mockReturnValue({
      header: { kid: "test-key-id" },
      payload: {
        azp: "test-app-id",
        roles: ["api.publisher.user"]
      }
    } as any);

    // Mock JWKS client
    const mockGetSigningKey = vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => {
      callback(null, {
        getPublicKey: () => "test-public-key"
      });
    });

    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: mockGetSigningKey
    } as any);

    // Mock JWT verify
    vi.mocked(jwt.default.verify).mockImplementation((_token, _key, _options, callback: any) => {
      callback(null, {
        azp: "test-app-id",
        roles: ["api.publisher.user"]
      });
    });

    const req = mockRequest("Bearer valid-token");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect((req as any).apiUser).toEqual({
      appId: "test-app-id",
      roles: ["api.publisher.user"]
    });
  });

  it("should reject token with invalid format (not an object)", async () => {
    const jwt = await import("jsonwebtoken");

    // Mock JWT decode to return string instead of object
    vi.mocked(jwt.default.decode).mockReturnValue("invalid-decoded-token" as any);

    const req = mockRequest("Bearer invalid-token");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 401,
      message: "Access denied due to invalid OAuth information"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should reject token missing kid in header", async () => {
    const jwt = await import("jsonwebtoken");

    // Mock JWT decode with missing kid
    vi.mocked(jwt.default.decode).mockReturnValue({
      header: {},
      payload: {}
    } as any);

    const req = mockRequest("Bearer token-without-kid");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 401,
      message: "Access denied due to invalid OAuth information"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should reject when JWKS client fails to fetch signing key", async () => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");

    // Mock JWT decode
    vi.mocked(jwt.default.decode).mockReturnValue({
      header: { kid: "test-key-id" },
      payload: {}
    } as any);

    // Mock JWKS client to return error
    const mockGetSigningKey = vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => {
      callback(new Error("Failed to fetch key from JWKS endpoint"));
    });

    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: mockGetSigningKey
    } as any);

    const req = mockRequest("Bearer token-with-fetch-error");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 401,
      message: "Access denied due to invalid OAuth information"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("should reject when JWT verification fails", async () => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");

    // Mock JWT decode
    vi.mocked(jwt.default.decode).mockReturnValue({
      header: { kid: "test-key-id" },
      payload: {}
    } as any);

    // Mock JWKS client
    const mockGetSigningKey = vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => {
      callback(null, {
        getPublicKey: () => "test-public-key"
      });
    });

    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: mockGetSigningKey
    } as any);

    // Mock JWT verify to fail
    vi.mocked(jwt.default.verify).mockImplementation((_token, _key, _options, callback: any) => {
      callback(new Error("Token signature verification failed"));
    });

    const req = mockRequest("Bearer token-with-bad-signature");
    const res = mockResponse();
    const middleware = authenticateApi();
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 401,
      message: "Access denied due to invalid OAuth information"
    });
    expect(mockNext).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith("API authentication error:", "Token verification failed: Token signature verification failed");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token-with-bad-signature");
    consoleErrorSpy.mockRestore();
  });

  it("should handle roles as undefined and reject", async () => {
    const jwt = await import("jsonwebtoken");
    const jwksClient = await import("jwks-rsa");

    // Mock JWT decode
    vi.mocked(jwt.default.decode).mockReturnValue({
      header: { kid: "test-key-id" },
      payload: {
        appid: "test-app-id"
      }
    } as any);

    // Mock JWKS client
    const mockGetSigningKey = vi.fn((_kid: string, callback: (err: Error | null, key?: any) => void) => {
      callback(null, {
        getPublicKey: () => "test-public-key"
      });
    });

    vi.mocked(jwksClient.default).mockReturnValue({
      getSigningKey: mockGetSigningKey
    } as any);

    // Mock JWT verify with no roles
    vi.mocked(jwt.default.verify).mockImplementation((_token, _key, _options, callback: any) => {
      callback(null, {
        appid: "test-app-id"
      });
    });

    const req = mockRequest("Bearer token-without-roles");
    const res = mockResponse();
    const middleware = authenticateApi();

    await middleware(req, res, mockNext);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 403,
      message: "Insufficient permissions. Required role: api.publisher.user"
    });
    expect(mockNext).not.toHaveBeenCalled();
  });
});
