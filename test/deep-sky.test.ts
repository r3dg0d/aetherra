import { expect, it } from "vitest";
import { DEEP_SKY_TARGETS } from "@/lib/astro/deep-sky";
import { planDeepSkyTarget } from "@/lib/astro/star-planner";

const input = { utc: "2024-03-20T12:00", latitude: "0", longitude: "0", minAltitude: "20" };

it("keeps four distinct bundled reference points with their source and object type", () => {
  expect(DEEP_SKY_TARGETS.map(({ id }) => id)).toEqual(["M1", "M13", "M31", "M42"]);
  for (const { ra, dec, source } of DEEP_SKY_TARGETS) {
    expect(ra).toBeGreaterThanOrEqual(0);
    expect(ra).toBeLessThan(360);
    expect(Math.abs(dec)).toBeLessThan(90);
    expect(new URL(source).hostname).toBe("science.nasa.gov");
  }
  const m42 = DEEP_SKY_TARGETS.find(({ id }) => id === "M42")!;
  expect(m42.ra).toBeCloseTo(15 * (5 + 35 / 60 + 17 / 3600), 2);
  expect(m42.dec).toBeCloseTo(-(5 + 23 / 60 + 27.99 / 3600), 2);
});

it("returns the below-horizon snapshot as geometry rather than silently changing targets", () => {
  const result = planDeepSkyTarget("M42", { ...input, latitude: "90" });
  expect(result.target.id).toBe("M42");
  expect(result.alt).toBeLessThan(0);
  expect(result.dark.windows).toEqual([]);
  expect(() => planDeepSkyTarget("M999", input)).toThrow(/catalog target/);
});

it("retains the target even when the daytime snapshot is below the floor", () => {
  const night = planDeepSkyTarget("M42", { ...input, utc: "2024-01-01T23:00" });
  expect(night.dark.windows.length).toBeGreaterThan(0);
  const day = planDeepSkyTarget("M42", { ...input, utc: "2024-01-01T12:00" });
  expect(day.solarAltitude).toBeGreaterThan(0);
  expect(day.dark.windows).toEqual(night.dark.windows);
  expect(day.date.getUTCHours()).toBe(12);
  expect(night.date.getUTCHours()).toBe(23);
});

it("plans up to seven consecutive UTC dates without shifting the selected sky snapshot", () => {
  const start = "2024-12-29T23:55";
  const weekly = planDeepSkyTarget("M42", { ...input, utc: start }, 7);
  const dates = ["2024-12-29", "2024-12-30", "2024-12-31", "2025-01-01", "2025-01-02", "2025-01-03", "2025-01-04"];
  expect(weekly.nightPlan.map(({ day }) => day.toISOString().slice(0, 10))).toEqual(dates);
  expect(weekly.date.toISOString().slice(0, 16)).toBe(start);
  const single = planDeepSkyTarget("M42", { ...input, utc: start });
  expect([weekly.alt, weekly.az, weekly.solarAltitude]).toEqual([single.alt, single.az, single.solarAltitude]);
  expect(weekly.dark).toEqual(single.dark);
  expect(weekly.nightPlan.some(({ qualifyingMs }) => qualifyingMs > 0)).toBe(true);
  weekly.nightPlan.forEach(({ windows, day, qualifyingMs }, index) => {
    expect(windows).toEqual(planDeepSkyTarget("M42", { ...input, utc: dates[index] + "T12:00" }).dark.windows);
    expect(qualifyingMs).toBe(windows.reduce((ms, { start, end }) => ms + (+end - +start), 0));
    windows.forEach(({ start, end }) => {
      expect(+start).toBeGreaterThanOrEqual(+day);
      expect(+end).toBeLessThanOrEqual(+day + 86_400_000);
    });
  });
});

it("rejects invalid lengths and a multi-day plan outside the supported calendar range", () => {
  for (const invalid of [0, -1, 2, 4, 8, 3.5, Infinity, NaN])
    expect(() => planDeepSkyTarget("M42", input, invalid)).toThrow(/1, 3 or 7 UTC dates/);
  expect(() => planDeepSkyTarget("M42", { ...input, utc: "2050-12-30T12:00" }, 3)).toThrow(/final UTC date/);
  expect(planDeepSkyTarget("M42", { ...input, utc: "2050-12-29T12:00" }, 3).nightPlan).toHaveLength(3);
});
