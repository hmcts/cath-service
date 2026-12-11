import { RedisStore } from "connect-redis";
import type { RequestHandler } from "express";
import session, { type SessionOptions } from "express-session";

export function expressSessionRedis(options: ExpressSessionRedisOptions): RequestHandler {
  const { redisConnection, sessionOptions = {}, storeOptions = {} } = options;

  const defaultSessionOptions: SessionOptions = {
    store: new RedisStore({
      client: redisConnection,
      prefix: "sess:",
      ...storeOptions
    }),
    secret: sessionOptions.secret ?? resolveSessionSecret(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      // Lax keeps the cookie off cross-site POSTs; every OAuth callback here returns via GET
      sameSite: "lax",
      // No default maxAge: a browser-session cookie, as legacy. The inactivity timeout is enforced server-side
      maxAge: options.cookieMaxAge
    }
  };

  return session({
    ...defaultSessionOptions,
    ...sessionOptions
  });
}

// No fallback: a known default would let anyone forge session cookies
function resolveSessionSecret(): string {
  if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET must be set");
  }

  return process.env.SESSION_SECRET;
}

export type ExpressSessionRedisOptions = {
  redisConnection: any; // Redis client instance from 'redis' package
  sessionOptions?: Partial<SessionOptions>;
  storeOptions?: {
    prefix?: string;
    ttl?: number;
    disableTouch?: boolean;
    disableTTL?: boolean;
  };
  cookieMaxAge?: number;
};
