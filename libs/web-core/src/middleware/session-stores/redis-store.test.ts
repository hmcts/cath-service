import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expressSessionRedis } from "./redis-store.js";

// Use class syntax for Vitest 4 constructor mocks
vi.mock("connect-redis", () => ({
  RedisStore: class MockRedisStore {
    redisStoreOptions: unknown;
    constructor(options: unknown) {
      this.redisStoreOptions = options;
    }
  }
}));

vi.mock("express-session", () => ({
  default: (options: unknown) => ({ sessionOptions: options })
}));

const SESSION_SECRET = generateSecret();

describe("expressSessionRedis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SESSION_SECRET = SESSION_SECRET;
    delete process.env.NODE_ENV;
  });

  it("should create session middleware with default options", () => {
    const mockRedisClient = { connect: vi.fn() };

    const middleware = expressSessionRedis({
      redisConnection: mockRedisClient
    });

    expect(middleware).toEqual({
      sessionOptions: expect.objectContaining({
        secret: SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: expect.objectContaining({
          secure: false,
          httpOnly: true,
          maxAge: undefined
        }),
        store: expect.objectContaining({
          redisStoreOptions: expect.objectContaining({
            client: mockRedisClient,
            prefix: "sess:"
          })
        })
      })
    });
  });

  it("should use SESSION_SECRET from environment", () => {
    const mockRedisClient = { connect: vi.fn() };

    const middleware = expressSessionRedis({
      redisConnection: mockRedisClient
    });

    expect(middleware).toEqual({
      sessionOptions: expect.objectContaining({
        secret: SESSION_SECRET
      })
    });
  });

  it("should set secure cookie in production", () => {
    process.env.NODE_ENV = "production";
    const mockRedisClient = { connect: vi.fn() };

    const middleware = expressSessionRedis({
      redisConnection: mockRedisClient
    });

    expect(middleware).toEqual({
      sessionOptions: expect.objectContaining({
        cookie: expect.objectContaining({
          secure: true
        })
      })
    });
  });

  it("should set the session cookie to SameSite=Lax", () => {
    const mockRedisClient = { connect: vi.fn() };

    const middleware = expressSessionRedis({
      redisConnection: mockRedisClient
    });

    expect(middleware).toEqual({
      sessionOptions: expect.objectContaining({
        cookie: expect.objectContaining({
          sameSite: "lax"
        })
      })
    });
  });

  it.each(["production", "development", undefined])("should throw when SESSION_SECRET is missing and NODE_ENV is %s", (nodeEnv) => {
    delete process.env.SESSION_SECRET;
    if (nodeEnv) process.env.NODE_ENV = nodeEnv;
    const mockRedisClient = { connect: vi.fn() };

    expect(() => expressSessionRedis({ redisConnection: mockRedisClient })).toThrow("SESSION_SECRET must be set");
  });

  it("should not require SESSION_SECRET when a secret is passed in session options", () => {
    delete process.env.SESSION_SECRET;
    const customSecret = generateSecret();
    const mockRedisClient = { connect: vi.fn() };

    const middleware = expressSessionRedis({
      redisConnection: mockRedisClient,
      sessionOptions: { secret: customSecret }
    });

    expect(middleware).toEqual({
      sessionOptions: expect.objectContaining({
        secret: customSecret
      })
    });
  });

  it("should allow custom store options", () => {
    const mockRedisClient = { connect: vi.fn() };

    const middleware = expressSessionRedis({
      redisConnection: mockRedisClient,
      storeOptions: {
        prefix: "myapp:",
        ttl: 3600,
        disableTouch: true
      }
    });

    expect(middleware).toEqual({
      sessionOptions: expect.objectContaining({
        store: expect.objectContaining({
          redisStoreOptions: expect.objectContaining({
            client: mockRedisClient,
            prefix: "myapp:",
            ttl: 3600,
            disableTouch: true
          })
        })
      })
    });
  });

  it("should default to a browser-session cookie with no maxAge", () => {
    const middleware = expressSessionRedis({ redisConnection: { connect: vi.fn() } }) as unknown as {
      sessionOptions: { cookie: { maxAge?: number; expires?: Date } };
    };

    expect(middleware.sessionOptions.cookie.maxAge).toBeUndefined();
    expect(middleware.sessionOptions.cookie.expires).toBeUndefined();
  });

  it("should apply an explicit cookieMaxAge", () => {
    const middleware = expressSessionRedis({ redisConnection: { connect: vi.fn() }, cookieMaxAge: 1000 * 60 * 15 }) as unknown as {
      sessionOptions: { cookie: { maxAge?: number } };
    };

    expect(middleware.sessionOptions.cookie.maxAge).toBe(1000 * 60 * 15);
  });

  it("should allow custom session options to override defaults", () => {
    const customSecret = generateSecret();
    const mockRedisClient = { connect: vi.fn() };

    const middleware = expressSessionRedis({
      redisConnection: mockRedisClient,
      sessionOptions: {
        secret: customSecret,
        resave: true,
        cookie: {
          secure: true,
          httpOnly: false,
          maxAge: 1000 * 60 * 30 // 30 minutes
        }
      }
    });

    expect(middleware).toEqual({
      sessionOptions: expect.objectContaining({
        secret: customSecret,
        resave: true,
        cookie: expect.objectContaining({
          secure: true,
          httpOnly: false,
          maxAge: 1000 * 60 * 30
        })
      })
    });
  });

  it("should work with any Redis client implementation", () => {
    // Test with ioredis-like client
    const ioredisClient = {
      connect: vi.fn(),
      set: vi.fn(),
      get: vi.fn()
    };

    const middleware1 = expressSessionRedis({
      redisConnection: ioredisClient
    });

    expect(middleware1).toBeDefined();

    // Test with node-redis-like client
    const nodeRedisClient = {
      connect: vi.fn().mockResolvedValue(undefined),
      quit: vi.fn()
    };

    const middleware2 = expressSessionRedis({
      redisConnection: nodeRedisClient
    });

    expect(middleware2).toBeDefined();
  });
});

function generateSecret() {
  return randomBytes(32).toString("hex");
}
