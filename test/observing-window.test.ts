import { describe, expect, it } from "vitest";
import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import { observingWindow } from "@/lib/astro/observing-window";

const base = { day: "2024-03-20", latitude: "0", longitude: "0", darkness: "astronomical" };

function altitude(date: Date) {
  const observer = new Observer(0, 0, 0);
  const eq = Equator(Body.Sun, date, observer, true, true);
  return Horizon(date, observer, eq.ra, eq.dec).altitude;
}

describe("offline twilight planner", () => {
  it("clips predawn and evening darkness to one UTC date and crosses the selected altitude", () => {
    const result = observingWindow(base);
    expect(result.windows).toHaveLength(2);
    const [morning, evening] = result.windows;
    expect(morning.start.toISOString()).toBe("2024-03-20T00:00:00.000Z");
    expect(evening.end.toISOString()).toBe("2024-03-21T00:00:00.000Z");
    expect(morning.end.getUTCHours()).toBe(4);
    expect(evening.start.getUTCHours()).toBe(19);
    expect(altitude(morning.end)).toBeCloseTo(-18, 2);
    expect(altitude(evening.start)).toBeCloseTo(-18, 2);
    expect(result.darkMinutes).toBeGreaterThan(550);
    expect(result.darkMinutes).toBeLessThan(600);
  });

  it("wider twilight thresholds return nested duration estimates", () => {
    const a = observingWindow(base).darkMinutes;
    const n = observingWindow({ ...base, darkness: "nautical" }).darkMinutes;
    const c = observingWindow({ ...base, darkness: "civil" }).darkMinutes;
    expect(a).toBeLessThan(n);
    expect(n).toBeLessThan(c);
  });

  it("distinguishes full and empty polar days and handles east-positive longitude", () => {
    expect(observingWindow({ ...base, latitude: "85", day: "2024-06-21" }).windows).toEqual([]);
    const winter = observingWindow({ ...base, latitude: "85", day: "2024-12-21" });
    expect(winter.darkMinutes).toBe(1440);
    expect(winter.windows).toEqual([{ start: winter.start, end: winter.end }]);
    const east = observingWindow({ ...base, longitude: "179.9" });
    expect(east.windows).toHaveLength(1);
    expect(east.windows[0].start.getUTCHours()).toBeLessThan(12);
    expect(east.windows[0].end.getUTCHours()).toBeGreaterThan(12);
  });

  it.each([
    { day: "2024-02-30" }, { day: "1800-01-01" }, { latitude: "91" },
    { longitude: " " }, { longitude: "Infinity" }, { darkness: "__proto__" },
  ])("rejects invalid input %j", (overrides) => {
    expect(() => observingWindow({ ...base, ...overrides })).toThrow();
  });
});
