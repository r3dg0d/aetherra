import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchJson } from "@/providers/core/http";
import { getBackoffUntil, listProviders, registerProvider } from "@/providers/core/registry";

const start = Date.parse("2026-12-04T04:00:00.250Z");
const url = "https://provider.example.test/fixture";
let sequence = 0;

function provider() {
  const id = `fixture-http-${++sequence}`;
  registerProvider({
    id, name: "Fixture provider", operator: "Fixture", homepage: url, license: "fixture",
    attribution: "fixture", dataClass: "LIVE", expectedRefreshSeconds: 60, requiresCredentials: false, envVars: [],
  });
  return id;
}

function throttled(status: number, retry: string, body: BodyInit = "fixture") {
  return new Response(body, { status, headers: { "Retry-After": retry } });
}

describe("provider Retry-After and response lifecycle", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(start); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("waits for a 503 HTTP-date, cancels the unread body, and counts the failure once", async () => {
    const id = provider();
    const resume = Date.parse("2026-12-04T04:02:00Z");
    const cancel = vi.fn();
    const fetch = vi.fn()
      .mockResolvedValueOnce(throttled(503, new Date(resume).toUTCString(), new ReadableStream({ cancel })))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);

    await expect(fetchJson(url, { provider: id })).rejects.toMatchObject({ status: 503, retryAfterSeconds: 120 });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(listProviders().find(({ meta }) => meta.id === id)?.status.consecutiveFailures).toBe(1);
    expect(getBackoffUntil(id)).toBeGreaterThanOrEqual(resume);
    vi.setSystemTime(resume - 1000);
    await expect(fetchJson(url, { provider: id })).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(resume + 1000);
    await expect(fetchJson(url, { provider: id })).resolves.toEqual({ ok: true });
    expect(listProviders().find(({ meta }) => meta.id === id)?.status.nextAllowedAt).toBeUndefined();
  });

  it.each(["-20", "+20", "1.7", "1e10", "Infinity", "99999999999999999999999999999"])(
    "uses its fallback for an invalid or unrepresentable delay %s", async (header) => {
      const id = provider();
      const fetch = vi.fn().mockResolvedValue(throttled(429, header));
      vi.stubGlobal("fetch", fetch);
      await expect(fetchJson(url, { provider: id, retries: 0 })).rejects.toMatchObject({ status: 429, retryAfterSeconds: 30 });
      expect(getBackoffUntil(id)).toBe(start + 30_000);
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["0", "Sun, 06 Nov 1994 08:49:37 GMT"])("accepts an elapsed delay %s", async (header) => {
    const id = provider();
    const fetch = vi.fn().mockResolvedValueOnce(throttled(429, header)).mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(fetchJson(url, { provider: id })).rejects.toMatchObject({ status: 429, retryAfterSeconds: 0 });
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(fetchJson(url, { provider: id })).resolves.toEqual({ ok: true });
  });

  it("preserves an active cooldown across older concurrent requests", async () => {
    const id = provider();
    const lateSuccess = Promise.withResolvers<Response>();
    const lateShorterCooldown = Promise.withResolvers<Response>();
    const fetch = vi.fn()
      .mockReturnValueOnce(lateSuccess.promise).mockReturnValueOnce(lateShorterCooldown.promise)
      .mockResolvedValueOnce(throttled(429, "120"));
    vi.stubGlobal("fetch", fetch);
    const older = fetchJson(url, { provider: id });
    const shorter = fetchJson(url, { provider: id });
    await expect(fetchJson(url, { provider: id })).rejects.toMatchObject({ status: 429, retryAfterSeconds: 120 });
    lateShorterCooldown.resolve(throttled(429, "10"));
    await expect(shorter).rejects.toMatchObject({ status: 429 });
    lateSuccess.resolve(Response.json({ old: true }));
    await expect(older).resolves.toEqual({ old: true });
    expect(getBackoffUntil(id)).toBe(start + 120_000);
    await expect(fetchJson(url, { provider: id })).rejects.toMatchObject({ status: 429, retryAfterSeconds: 120 });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("observes a concurrent throttle before an already scheduled retry", async () => {
    const id = provider();
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response("temporary error", { status: 500 }))
      .mockResolvedValueOnce(throttled(429, "120"));
    vi.stubGlobal("fetch", fetch);
    const retry = expect(fetchJson(url, { provider: id }))
      .rejects.toMatchObject({ status: 429, retryAfterSeconds: 120 });
    await expect(fetchJson(url, { provider: id })).rejects.toMatchObject({ status: 429 });
    await vi.advanceTimersByTimeAsync(1000);
    await retry;
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
