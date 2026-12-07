import type { ProviderMetadata, ProviderStatus } from "./types";

type Entry = { meta: ProviderMetadata; status: ProviderStatus; isConfigured: () => boolean; backoffUntil?: number };
const g = globalThis as unknown as { __aetherraProviders?: Map<string, Entry> };
const reg: Map<string, Entry> = (g.__aetherraProviders ??= new Map());

export function registerProvider(meta: ProviderMetadata, isConfigured: () => boolean = () => true) {
  if (!reg.has(meta.id)) {
    reg.set(meta.id, { meta, isConfigured, status: { id: meta.id, configured: isConfigured(), state: "idle", consecutiveFailures: 0 } });
  }
  return meta;
}

export function recordSuccess(id: string) {
  const e = reg.get(id);
  if (!e) return;
  // An older in-flight success must not cancel a cooldown from another request.
  if (e.backoffUntil !== undefined && e.backoffUntil <= Date.now()) e.backoffUntil = undefined;
  e.status = {
    ...e.status, state: "ok", lastSuccess: new Date().toISOString(), consecutiveFailures: 0,
    nextAllowedAt: e.backoffUntil ? new Date(e.backoffUntil).toISOString() : undefined,
  };
}

export function recordFailure(id: string, message: string, retryAfterSeconds?: number) {
  const e = reg.get(id);
  if (!e) return;
  const failures = e.status.consecutiveFailures + 1;
  // Circuit breaker: exponential backoff after repeated failures (cap 30 min).
  const backoffSec = retryAfterSeconds ?? (failures >= 3 ? Math.min(1800, 15 * 2 ** (failures - 3)) : 0);
  const now = Date.now();
  // Keep the longest active cooldown, including when older requests complete out of order.
  const next = Math.max(e.backoffUntil ?? 0, Math.min(8.64e15, now + backoffSec * 1000));
  e.backoffUntil = next > now ? next : undefined;
  e.status = {
    ...e.status,
    state: failures >= 3 ? "down" : "degraded",
    lastError: message,
    lastErrorAt: new Date().toISOString(),
    consecutiveFailures: failures,
    nextAllowedAt: e.backoffUntil ? new Date(e.backoffUntil).toISOString() : undefined,
  };
}

export function getBackoffUntil(id: string) {
  return reg.get(id)?.backoffUntil;
}

export function listProviders() {
  return [...reg.values()].map((e) => ({
    meta: e.meta,
    status: { ...e.status, configured: e.isConfigured(), state: e.isConfigured() ? e.status.state : ("unconfigured" as const) },
  }));
}
