const CACHE_TTL_ENV = "USER_COMMUNICATION_CACHE_TTL_MS";
const DEFAULT_CACHE_TTL_MS = 60_000;
const FAILURE_TTL_MS = 10_000;
const LOAD_TIMEOUT_MS = 1_000;
const NON_NEGATIVE_INTEGER_PATTERN = /^\d+$/;

export function createTtlCache<T>(load: () => Promise<T>, ttlMs: number, fallback: T): TtlCache<T> {
  let entry: CacheEntry<T> | undefined;

  return {
    get: () => {
      if (entry && Date.now() < entry.expires) {
        return entry.promise;
      }

      const promise = withTimeout(load(), LOAD_TIMEOUT_MS);
      const current: CacheEntry<T> = { expires: Date.now() + ttlMs, promise };
      entry = current;

      // Serve the fallback for a short time after a failure, so a database outage does not make
      // every request wait on a failing query. Never for longer than the normal TTL, so 0 still disables caching
      promise.catch(() => {
        if (entry === current) {
          entry = { expires: Date.now() + Math.min(ttlMs, FAILURE_TTL_MS), promise: Promise.resolve(fallback) };
        }
      });

      return promise;
    }
  };
}

export function readCacheTtlMs(): number {
  const value = process.env[CACHE_TTL_ENV];
  if (value === undefined || !NON_NEGATIVE_INTEGER_PATTERN.test(value)) {
    return DEFAULT_CACHE_TTL_MS;
  }

  return Number(value);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Load timed out after ${timeoutMs}ms`)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

interface CacheEntry<T> {
  expires: number;
  promise: Promise<T>;
}

export interface TtlCache<T> {
  get: () => Promise<T>;
}
