import { describe, expect, it } from "vitest";
import * as sat from "@/lib/orbit/satellite";
import { ISS_TEACHING_TLE, planPasses, parsePlannerTle, parsePlannerUtc, plannerStartRange, plannerWindow, TEACHING_START } from "@/lib/orbit/pass-planner";

const base = { elements: ISS_TEACHING_TLE, startUtc: TEACHING_START, latitude: "51.4769", longitude: "0" };

describe("offline TLE pass planner", () => {
  it("computes ordered complete passes in the UTC window and verifies geometric horizon crossings", () => {
    const result = planPasses(base);
    const rec = parsePlannerTle(base.elements).rec;
    const location = { latitude: sat.degreesToRadians(Number(base.latitude)), longitude: 0, height: 0 };
    const elevation = (date: Date) => {
      const state = sat.propagate(rec, date)!;
      return sat.radiansToDegrees(sat.ecfToLookAngles(location, sat.eciToEcf(state.position, sat.gstime(date))).elevation);
    };
    expect(result.sample).toBe(true);
    expect(result.id).toBe(25544);
    expect(result.epoch.toISOString()).toBe("2024-01-01T12:00:00.000Z");
    expect(result.end.toISOString()).toBe("2024-01-03T12:00:00.000Z");
    expect(result.passes.length).toBeGreaterThan(0);
    for (const pass of result.passes) {
      expect(pass.rise.getTime()).toBeGreaterThanOrEqual(result.start.getTime());
      expect(pass.set.getTime()).toBeLessThanOrEqual(result.end.getTime());
      expect(pass.culmination.getTime()).toBeGreaterThanOrEqual(pass.rise.getTime());
      expect(pass.culmination.getTime()).toBeLessThan(pass.set.getTime());
      if (pass.rise.getTime() !== result.start.getTime()) expect(elevation(pass.rise)).toBeCloseTo(0, 2);
      expect(elevation(pass.set)).toBeCloseTo(0, 2);
      expect(elevation(pass.culmination)).toBeCloseTo(pass.maxElevationDeg, 4);
      expect(pass.maxElevationDeg).toBeGreaterThanOrEqual(10);
    }
  });

  it("recognizes the synthetic orbit even if its name is changed or omitted", () => {
    expect(parsePlannerTle(base.elements.split("\n").slice(1).join("\r\n")).sample).toBe(true);
    expect(parsePlannerTle(base.elements.replace("ISS-like classroom example (synthetic)", "renamed")).sample).toBe(true);
  });

  it("rejects a corrupted checksum, invalid dates or coordinates, and over-aged windows", () => {
    expect(() => parsePlannerTle(base.elements.replace("51.6416", "51.7416"))).toThrow(/checksum/i);
    expect(() => parsePlannerUtc("2024-02-31T12:00")).toThrow(/valid UTC/);
    expect(() => planPasses({ ...base, latitude: "" })).toThrow(/latitude/i);
    expect(() => planPasses({ ...base, longitude: "180.1" })).toThrow(/longitude/i);
    expect(() => planPasses({ ...base, startUtc: "2024-01-07T12:00" })).toThrow(/seven days/);
  });
});

it("rounds both allowable start bounds inward at minute precision", () => {
  const epoch = new Date("2024-01-08T12:16:30.500Z");
  const range = plannerStartRange(epoch);
  expect(range.atEpoch.toISOString()).toBe("2024-01-08T12:16:00.000Z");
  expect(range.earliest.toISOString()).toBe("2024-01-01T12:17:00.000Z");
  expect(range.latest.toISOString()).toBe("2024-01-13T12:16:00.000Z");
  expect(plannerWindow(epoch, range.atEpoch)).toMatchObject({ age: "near", direction: "straddles" });
  expect(plannerWindow(epoch, range.earliest)).toMatchObject({ age: "caution", direction: "before" });
  expect(plannerWindow(epoch, range.latest)).toMatchObject({ age: "caution", direction: "after" });
  expect(plannerWindow(epoch, new Date(range.earliest.getTime() - 60_000)).age).toBe("outside");
  expect(plannerWindow(epoch, new Date(range.latest.getTime() + 60_000)).age).toBe("outside");
});

it("admits exact seven-day boundaries and bases warnings on the requested window, not now", () => {
  const epoch = new Date("2024-01-08T12:00:00Z");
  expect(plannerWindow(epoch, new Date("2024-01-01T12:00:00Z"))).toMatchObject({ age: "caution", farthestDays: 7 });
  expect(plannerWindow(epoch, new Date("2024-01-13T12:00:00Z"))).toMatchObject({ age: "caution", farthestDays: 7 });
  expect(plannerWindow(epoch, new Date("2024-01-09T12:00:00Z"))).toMatchObject({ age: "near", farthestDays: 3 });
});

it("recalculates both crossings at a selected observing elevation without changing the fixture peak", () => {
  const baseline = planPasses(base).passes[0];
  const raised = planPasses({ ...base, observingFloor: "20" });
  const first = raised.passes[0];
  const rec = parsePlannerTle(base.elements).rec;
  const location = { latitude: sat.degreesToRadians(Number(base.latitude)), longitude: 0, height: 0 };
  const elevation = (d: Date) => {
    const state = sat.propagate(rec, d)!;
    return sat.radiansToDegrees(sat.ecfToLookAngles(location, sat.eciToEcf(state.position, sat.gstime(d))).elevation);
  };

  expect(raised.minimumPeak).toBe(20);
  expect(first.culmination).toEqual(baseline.culmination);
  expect(first.rise.getTime()).toBeGreaterThan(baseline.rise.getTime());
  expect(first.set.getTime()).toBeLessThan(baseline.set.getTime());
  expect(elevation(first.rise)).toBeCloseTo(20, 2);
  expect(elevation(first.set)).toBeCloseTo(20, 2);
  expect(planPasses({ ...base, observingFloor: "60" }).passes.every((pass) => pass.maxElevationDeg >= 60)).toBe(true);
  expect(() => planPasses({ ...base, observingFloor: "-1" })).toThrow(/between 0 and 60/);
  expect(() => planPasses({ ...base, observingFloor: "61" })).toThrow(/between 0 and 60/);
});
