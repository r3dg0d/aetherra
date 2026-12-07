import { afterEach, expect, it, vi } from "vitest";
import { normalizeStreetlightView, streetlightViewKey, type StreetlightBounds } from "@/lib/streetlight-view";
import { GET } from "@/app/api/streetlights/route";
import { clearCache } from "@/providers/core/cache";
import { recordSuccess } from "@/providers/core/registry";

const query = (suffix = "s=11.00&w=12.00&n=11.02&e=12.02") =>
  new Request(`http://127.0.0.1/api/streetlights?${suffix}`);

afterEach(() => {
  clearCache();
  recordSuccess("overpass");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("reports the original timestamp and no-store when a stale map survives a provider failure", async () => {
  const now = new Date("2026-12-03T12:00:00.000Z");
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ elements: [{ type: "node", id: 1, lat: 11.01, lon: 12.01 }] }))
    .mockResolvedValueOnce(new Response("fixture unavailable", { status: 503, headers: { "Retry-After": "120" } }))
    .mockResolvedValueOnce(Response.json({ elements: [{ type: "node", id: 2, lat: 11.01, lon: 12.01 }] }));
  vi.stubGlobal("fetch", fetch);

  const fresh = await GET(query());
  expect(fresh.status).toBe(200);
  expect(fresh.headers.get("Cache-Control")).toContain("max-age=3600");
  expect(await fresh.json()).toMatchObject({ dataClass: "HISTORICAL", stale: false, fetchedAt: now.toISOString() });

  vi.setSystemTime(now.getTime() + 25 * 3600_000);
  const stale = await GET(query());
  expect(stale.status).toBe(200);
  expect(stale.headers.get("Cache-Control")).toBe("no-store");
  expect(await stale.json()).toMatchObject({
    dataClass: "HISTORICAL", stale: true, fetchedAt: now.toISOString(),
    data: [{ id: 1, lat: 11.01, lon: 12.01 }], notice: expect.stringMatching(/cached/i),
  });

  const different = await GET(query("s=10.00&w=12.00&n=10.02&e=12.02"));
  expect(different.status).toBe(502);
  expect(different.headers.get("Retry-After")).toBe("120");
  expect(await different.json()).toMatchObject({ dataClass: "UNAVAILABLE", data: [] });
  expect(fetch).toHaveBeenCalledTimes(2);

  const recoveredAt = now.getTime() + 25 * 3600_000 + 120_001;
  vi.setSystemTime(recoveredAt);
  const recovered = await GET(query());
  expect(recovered.headers.get("Cache-Control")).toContain("max-age=3600");
  expect(await recovered.json()).toMatchObject({
    dataClass: "HISTORICAL", stale: false, fetchedAt: new Date(recoveredAt).toISOString(), data: [{ id: 2 }],
  });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("accepts a rounded view at exactly 0.05 square degrees", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ elements: [] }));
  vi.stubGlobal("fetch", fetch);
  expect((await GET(query("s=11&w=120&n=11.1&e=120.5"))).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it.each([
  "s=91&w=12&n=91.02&e=12.02",
  "s=11&w=-181&n=11.02&e=-180.98",
  "s=11&w=12&n=10.98&e=12.02",
  "s=11&w=179.99&n=11.02&e=-179.99",
  "s=11&w=12&n=10.99&e=11.99",
  "s=11&w=120&n=11.1&e=120.51",
])("rejects unsupported bounds before calling Overpass (%s)", async (bounds) => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ elements: [] }));
  vi.stubGlobal("fetch", fetch);
  expect((await GET(query(bounds))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

const lamp = { type: "node", id: 1, lat: 11.01, lon: 12.01 };

it("keeps the last good cache when a successful HTTP response contains an Overpass error remark", async () => {
  vi.useFakeTimers();
  const now = new Date("2026-12-03T12:00:00.000Z");
  vi.setSystemTime(now);
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ elements: [lamp] }))
    .mockResolvedValueOnce(Response.json({ remark: "private upstream detail", elements: [] })));
  expect((await GET(query())).status).toBe(200);
  vi.setSystemTime(now.getTime() + 25 * 3600_000);
  const stale = await GET(query());
  expect(stale.headers.get("Cache-Control")).toBe("no-store");
  expect(await stale.json()).toMatchObject({
    stale: true, fetchedAt: now.toISOString(), data: [{ id: lamp.id }],
  });
});

it.each([
  { elements: [{ ...lamp, lat: 22 }] },
  { elements: [lamp, lamp] },
  { elements: [{ ...lamp, type: "way" }] },
  { remark: "private upstream detail", elements: [lamp] },
  { elements: Array.from({ length: 5001 }, (_, id) => ({ ...lamp, id: id + 1 })) },
])("withholds invalid or truncated successful upstream replies", async (payload) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(payload)));
  const response = await GET(query());
  expect(response.status).toBe(502);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const body = await response.json();
  expect(body).toMatchObject({ dataClass: "UNAVAILABLE", data: [] });
  expect(body.notice).not.toContain("private upstream detail");
});

it("uses the same query key for small camera movement within the rounded bounds", () => {
  const original = { s: 11, w: 12, n: 11.02, e: 12.02 };
  const shifted = { ...original, w: 12.002, e: 12.022 };
  const moved = { ...original, w: 12.02, e: 12.04 };
  const key = (bounds: StreetlightBounds) => streetlightViewKey(normalizeStreetlightView(bounds)!);
  expect(key(original)).toBe(key(shifted));
  expect(key(original)).not.toBe(key(moved));
});
