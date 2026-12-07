import { afterEach, describe, expect, it, vi } from "vitest";
import { cached, clearCache, peekCache } from "@/providers/core/cache";

afterEach(() => clearCache());

describe("provider cache", () => {
  it("coalesces a refresh and gives all callers the same freshness timestamp", async () => {
    vi.spyOn(Date, "now").mockImplementation(() => ++clock);
    let clock = 0;
    try {
      const loader = vi.fn(async () => "observed");
      const [a, b] = await Promise.all([cached("x", 10, loader), cached("x", 10, loader)]);
      expect(loader).toHaveBeenCalledTimes(1);
      expect(a).toEqual(b);
      expect(peekCache("x")?.fetchedAt).toBe(a.fetchedAt);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("preserves the original timestamp and labels synchronous provider failure stale", async () => {
    const ok = await cached("x", 0, async () => 42);
    const stale = await cached("x", 0, () => { throw new Error("upstream unavailable"); });
    expect(stale).toEqual({ value: 42, fetchedAt: ok.fetchedAt, fromCache: true,
      stale: true, error: "upstream unavailable" });
    await expect(cached("missing", 0, () => { throw new Error("offline"); })).rejects.toThrow("offline");
  });

  it("does not repopulate after clear or remove the replacement's pending request", async () => {
    const a = Promise.withResolvers<string>();
    const b = Promise.withResolvers<string>();
    const old = cached("x", 0, () => a.promise);
    clearCache();
    const current = cached("x", 0, () => b.promise);
    a.resolve("old");
    expect((await old).value).toBe("old");
    expect(peekCache("x")).toBeUndefined();
    const extra = vi.fn(async () => "wrong");
    const joined = cached("x", 0, extra);
    b.resolve("new");
    expect((await current).value).toBe("new");
    expect((await joined).value).toBe("new");
    expect(extra).not.toHaveBeenCalled();
    expect(peekCache("x")?.value).toBe("new");
  });

  it("evicts least-recently-used values when the cache reaches its cap", async () => {
    await cached("pinned", 60_000, async () => 7);
    for (let i = 0; i < 2047; i++) await cached(String(i), 60_000, async () => i);
    expect((await cached("pinned", 60_000, async () => 0)).value).toBe(7);
    await cached("next", 60_000, async () => 9);
    expect(peekCache("pinned")?.value).toBe(7);
    expect(peekCache("0")).toBeUndefined();
    expect(peekCache("1")?.value).toBe(1);
  });
});
