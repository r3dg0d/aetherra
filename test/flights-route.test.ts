import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/flights/route";
import { clearCache } from "@/providers/core/cache";
import { listProviders, recordSuccess } from "@/providers/core/registry";

const now = 1_800_000_000;
const query = (params = "") => new Request(`http://127.0.0.1/api/flights?${params}`);
const valid = ["abc123", " FIX ", "Fixture", now - 8, now - 2, 8, 48, 900, false, 75, 10, 0];

afterEach(() => {
  clearCache();
  if (vi.isFakeTimers()) vi.setSystemTime((now + 86_400) * 1000);
  recordSuccess("opensky");
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  "lamin=46&lamax=92",
  "lomin=-181&lomax=12",
  "lamin=oops",
  "lamin=",
  "lamin=-0.01&lamax=19.98&lomin=-0.01&lomax=19.98",
])("rejects invalid or excess rounded bounds before a provider request (%s)", async (params) => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ time: now, states: [] }));
  vi.stubGlobal("fetch", fetch);
  expect((await GET(query(params))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it("coalesces rounded requests and shows only measured aircraft in each requested view", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(now * 1000);
  const fetch = vi.fn().mockResolvedValue(Response.json({
    time: now - 1, states: [
      valid, ["abc124", null, "Fixture", now - 45, now - 1, 8.2, 48.2, null, false],
      ["abc125", null, "Fixture", null, now - 1, 8.1, 48, null, false],
      ["abc126", null, "Fixture", now + 600, now - 1, 8.1, 48, null, false],
      ["abc127", null, "Fixture", now - 5, now - 1, 888, 48, null, false],
    ],
  }));
  vi.stubGlobal("fetch", fetch);
  const shared = "lamin=47.1&lamax=48.3&lomin=7.8";
  const wide = await GET(query(`${shared}&lomax=8.4`));
  expect(await wide.json()).toMatchObject({
    dataClass: "DELAYED", ageSeconds: 45, data: { states: [{ icao24: "abc123" }, { icao24: "abc124" }] },
  });
  const narrow = await GET(query(`${shared}&lomax=8.1`));
  expect(await narrow.json()).toMatchObject({
    dataClass: "LIVE", ageSeconds: 8, data: { states: [{ icao24: "abc123", callsign: "FIX" }] },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("honors the documented quota header and withholds a different view until reset", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(now * 1000);
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "X-Rate-Limit-Retry-After-Seconds": "120" } }))
    .mockResolvedValueOnce(Response.json({ time: now + 120, states: null }));
  vi.stubGlobal("fetch", fetch);
  const refused = await GET(query());
  expect(refused.status).toBe(502);
  expect(refused.headers.get("Retry-After")).toBe("120");
  vi.advanceTimersByTime(45_000);
  const other = await GET(query("lamin=40&lamax=41"));
  expect(other.status).toBe(502);
  expect(other.headers.get("Retry-After")).toBe("75");
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(75_000);
  expect((await GET(query())).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("uses the cached observation with its original timestamp when the new payload is malformed", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(now * 1000);
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ time: now, states: [valid] }))
    .mockResolvedValueOnce(Response.json({ time: "bogus", states: [] }));
  vi.stubGlobal("fetch", fetch);
  expect((await GET(query())).status).toBe(200);
  vi.advanceTimersByTime(16_000);
  const delayed = await GET(query());
  expect(delayed.headers.get("Cache-Control")).toBe("no-store");
  expect(await delayed.json()).toMatchObject({
    dataClass: "DELAYED", stale: true, fetchedAt: new Date(now * 1000).toISOString(),
    data: { states: [{ icao24: "abc123" }] },
  });
  expect(listProviders().find((p) => p.meta.id === "opensky")?.status).toMatchObject({
    state: "degraded", consecutiveFailures: 1, lastError: "OpenSky returned an invalid snapshot",
  });
});
