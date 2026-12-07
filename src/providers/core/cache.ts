/**
 * Bounded in-process TTL cache with request coalescing and stale-on-error.
 * Upstream outages return the last good resident value, explicitly marked stale.
 */
type Slot<T> = { value: T; fetchedAt: number };
const MAX_ENTRIES = 2048;
const g = globalThis as unknown as {
  __aetherraCache?: Map<string, Slot<unknown>>;
  __aetherraInflight?: Map<string, Promise<Slot<unknown>>>;
};
const store = (g.__aetherraCache ??= new Map());
const inflight = (g.__aetherraInflight ??= new Map());

export interface CachedResult<T> {
  value: T;
  fetchedAt: number;
  fromCache: boolean;
  stale: boolean;
  error?: string;
}

function remember(key: string, slot: Slot<unknown>) {
  store.delete(key);
  store.set(key, slot);
  if (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next();
    if (!oldest.done) store.delete(oldest.value);
  }
}

export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>, opts: { now?: number } = {}): Promise<CachedResult<T>> {
  const now = opts.now ?? Date.now();
  const hit = store.get(key) as Slot<T> | undefined;
  if (hit && now - hit.fetchedAt < ttlMs) {
    remember(key, hit);
    return { ...hit, fromCache: true, stale: false };
  }
  let request = inflight.get(key) as Promise<Slot<T>> | undefined;
  if (!request) {
    // Defer even synchronous loader errors into the common stale/error path.
    const pending = Promise.resolve().then(loader).then((value) => {
      const slot = { value, fetchedAt: Date.now() };
      // An invalidation or replacement must not repopulate the cache.
      if (inflight.get(key) === pending) remember(key, slot);
      return slot;
    });
    request = pending;
    inflight.set(key, pending);
    const release = () => {
      if (inflight.get(key) === pending) inflight.delete(key);
    };
    void pending.then(release, release);
  }
  try {
    return { ...(await request), fromCache: false, stale: false };
  } catch (e) {
    if (hit) {
      if (store.get(key) === hit) remember(key, hit);
      return { ...hit, fromCache: true, stale: true, error: e instanceof Error ? e.message : String(e) };
    }
    throw e;
  }
}

export function peekCache<T>(key: string): Slot<T> | undefined {
  return store.get(key) as Slot<T> | undefined;
}

export function clearCache() {
  store.clear();
  inflight.clear();
}
