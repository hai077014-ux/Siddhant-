/**
 * Pure performance & device-tier utilities shared by canvas renderers and API client.
 * Decoupled from DOM APIs so every edge case can be unit-tested deterministically.
 */

export interface CanvasPerfInput {
  viewportWidth: number;
  devicePixelRatio: number;
  hardwareConcurrency?: number;
  prefersReducedMotion?: boolean;
  isScrolling?: boolean;
}

export interface CanvasPerfProfile {
  dpr: number;
  targetFps: number;
  frameIntervalMs: number;
  tier: 'low' | 'balanced' | 'high';
}

/**
 * Computes an optimal DPR cap and smooth frame pacing interval for the ambient
 * bioluminescent overlay across low-end Android phones, standard mobile devices,
 * and desktops—preserving all 10 glowing creatures while eliminating GPU fill-rate
 * bottlenecks and main-thread jank.
 */
export function computeCanvasPerfProfile(input: CanvasPerfInput): CanvasPerfProfile {
  const vw = Math.max(1, Number.isFinite(input.viewportWidth) ? input.viewportWidth : 1024);
  const rawDpr = Math.max(1, Number.isFinite(input.devicePixelRatio) ? input.devicePixelRatio : 1);
  const cores =
    typeof input.hardwareConcurrency === 'number' && input.hardwareConcurrency > 0
      ? input.hardwareConcurrency
      : 4;

  const isMobile = vw < 768;
  const isLowCore = cores <= 4;

  let tier: 'low' | 'balanced' | 'high';
  if (input.prefersReducedMotion || (isMobile && isLowCore)) {
    tier = 'low';
  } else if (isMobile || isLowCore) {
    tier = 'balanced';
  } else {
    tier = 'high';
  }

  // Soft bioluminescent strokes look crisp at 1.0x mobile / 1.25x desktop while
  // cutting fragment fill-rate by 2.5x–3.5x on high-DPI Android displays.
  const maxDpr = tier === 'low' ? 1 : tier === 'balanced' ? 1.15 : 1.25;
  const dpr = Math.min(rawDpr, maxDpr);

  let targetFps: number;
  if (input.prefersReducedMotion) {
    targetFps = 18;
  } else if (input.isScrolling) {
    // Keep scrolling silky at 60Hz by letting the ambient overlay gently pace at 24fps during scroll bursts
    targetFps = 24;
  } else if (tier === 'low') {
    targetFps = 28;
  } else if (tier === 'balanced') {
    targetFps = 36;
  } else {
    targetFps = 45;
  }

  return {
    dpr,
    targetFps,
    frameIntervalMs: Math.round((1000 / targetFps) * 100) / 100,
    tier,
  };
}

export interface ApiCacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface ApiDeduplicator {
  run: <T>(
    key: string,
    fetcher: () => Promise<T>,
    options?: { ttlMs?: number; now?: number }
  ) => Promise<T>;
  invalidate: (keyPrefix?: string) => void;
  size: () => { inFlight: number; cached: number };
}

/**
 * Lightweight in-flight GET request deduplicator with optional short TTL cache.
 * Prevents duplicate concurrent requests during rapid tab switches or strict-mode
 * double mounts without ever caching mutations or stale user records.
 */
export function createApiDeduplicator(): ApiDeduplicator {
  const inFlight = new Map<string, Promise<unknown>>();
  const cache = new Map<string, ApiCacheEntry<unknown>>();

  return {
    async run<T>(
      key: string,
      fetcher: () => Promise<T>,
      options: { ttlMs?: number; now?: number } = {}
    ): Promise<T> {
      const ttlMs = options.ttlMs ?? 0;
      const now = options.now ?? Date.now();

      if (ttlMs > 0) {
        const hit = cache.get(key);
        if (hit && hit.expiresAt > now) {
          return hit.value as T;
        }
        if (hit) {
          cache.delete(key);
        }
      }

      const existing = inFlight.get(key);
      if (existing) {
        return existing as Promise<T>;
      }

      const promise = Promise.resolve()
        .then(() => fetcher())
        .then((result) => {
          if (ttlMs > 0) {
            cache.set(key, {
              value: result,
              expiresAt: (options.now ?? Date.now()) + ttlMs,
            });
          }
          return result;
        })
        .finally(() => {
          inFlight.delete(key);
        });

      inFlight.set(key, promise);
      return promise;
    },

    invalidate(keyPrefix?: string) {
      if (!keyPrefix) {
        cache.clear();
        return;
      }
      for (const key of cache.keys()) {
        if (key.startsWith(keyPrefix)) {
          cache.delete(key);
        }
      }
    },

    size() {
      return { inFlight: inFlight.size, cached: cache.size };
    },
  };
}
