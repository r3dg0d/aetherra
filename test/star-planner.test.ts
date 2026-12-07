import { expect, it } from "vitest";
import { AstroTime, EquatorFromVector, Horizon, Observer, RotateVector, Rotation_EQJ_EQD, Vector } from "astronomy-engine";
import source from "../public/data/stars.json";
import { planNamedStarWindow, planNamedStars, STAR_RESULT_LIMIT } from "@/lib/astro/star-planner";

const catalog = source.stars.flatMap(([hip, ra, dec, magnitude, , name]) =>
  typeof hip === "number" && typeof ra === "number" && typeof dec === "number" &&
  typeof magnitude === "number" && magnitude <= 4 && typeof name === "string" && name
    ? [{ hip, ra, dec, magnitude, name }] : []);
const base = { utc: "2024-03-20T00:00", latitude: "51.4769", longitude: "0", minAltitude: "15", query: "" };

it("projects the fixed catalog into consistent geometric azimuth and elevation", () => {
  const result = planNamedStars(catalog, { ...base, query: "pOLaRis" });
  expect(result.total).toBe(1);
  const [entry] = result.entries;
  expect(entry.hip).toBe(11767);
  expect(entry.alt).toBeGreaterThan(50);
  expect(entry.alt).toBeLessThan(53);
  expect(Math.min(entry.az, 360 - entry.az)).toBeLessThan(3);

  // Independent transform via equator-of-date, not the planner's HOR matrix.
  const ra = entry.ra * Math.PI / 180;
  const dec = entry.dec * Math.PI / 180;
  const t = Rotation_EQJ_EQD(result.date);
  const hourAngle = EquatorFromVector(RotateVector(t, new Vector(
    Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec), new AstroTime(result.date),
  )));
  const hor = Horizon(result.date, new Observer(51.4769, 0, 0), hourAngle.ra, hourAngle.dec);
  expect(hor.altitude).toBeCloseTo(entry.alt, 8);
  expect(hor.azimuth).toBeCloseTo(entry.az, 8);
});

it("filter and fixed-size display do not let daylight or dimmer targets masquerade as visibility", () => {
  const noon = planNamedStars(catalog, { ...base, utc: "2024-03-20T12:00", minAltitude: "0" });
  expect(noon.solarAltitude).toBeGreaterThan(0);
  expect(noon.total).toBeGreaterThan(STAR_RESULT_LIMIT);
  expect(noon.entries).toHaveLength(STAR_RESULT_LIMIT);
  expect(noon.entries.map(({ magnitude }) => magnitude)).toEqual(noon.entries.map(({ magnitude }) => magnitude).toSorted((a, b) => a - b));
  expect(planNamedStars(catalog, { ...base, query: "hip 11767" }).total).toBe(1);
  expect(planNamedStars(catalog, { ...base, query: "Polaris", minAltitude: "70" }).total).toBe(0);
});

it.each([
  { utc: "2024-02-30T00:00" }, { utc: "1949-12-31T23:59" }, { latitude: "Infinity" },
  { longitude: " " }, { minAltitude: "90" }, { query: "x".repeat(49) },
])("rejects invalid input %j", (overrides) => {
  expect(() => planNamedStars(catalog, { ...base, ...overrides })).toThrow();
});

it("combines the selected star elevation and astronomical darkness over the UTC date", () => {
  const input = { ...base, latitude: "0", query: "Sirius", minAltitude: "20" };
  const result = planNamedStarWindow(catalog, input);
  expect(result.target.hip).toBe(32349);
  expect(result.threshold).toBe(-18);
  expect(result.windows.length).toBeGreaterThan(0);
  expect(result.windows).toEqual(planNamedStarWindow(catalog, { ...input, utc: "2024-03-20T23:59" }).windows);
  for (const interval of result.windows) {
    const midpoint = new Date((+interval.start + +interval.end) / 2).toISOString().slice(0, 16);
    const estimate = planNamedStars(catalog, { ...input, utc: midpoint });
    expect(estimate.solarAltitude).toBeLessThan(-18);
    expect(estimate.entries[0].alt).toBeGreaterThan(20);
  }
  expect(result.windows.some(({ start, end }) => [start, end].some((edge) => {
    const estimate = planNamedStars(catalog, { ...input, minAltitude: "0", utc: edge.toISOString().slice(0, 16) });
    return Math.abs((estimate.entries[0]?.alt ?? -99) - 20) < 0.5;
  }))).toBe(true);
});

it("matches full and empty polar darkness without claiming that the target is seen", () => {
  const polar = { ...base, latitude: "85", query: "HIP 11767", minAltitude: "70" };
  const winter = planNamedStarWindow(catalog, { ...polar, utc: "2024-12-21T12:00" });
  expect(winter.windows).toEqual([{ start: new Date("2024-12-21T00:00Z"), end: new Date("2024-12-22T00:00Z") }]);
  expect(planNamedStarWindow(catalog, { ...polar, utc: "2024-06-21T12:00" }).windows).toEqual([]);
  expect(planNamedStarWindow(catalog, { ...polar, utc: "2024-12-21T12:00", query: "Sirius" }).windows).toEqual([]);
  expect(() => planNamedStarWindow(catalog, { ...polar, query: "Pol" })).toThrow(/exact star name/);
});
