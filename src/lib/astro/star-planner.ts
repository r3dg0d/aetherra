import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import { deepSkyTargetById } from "./deep-sky";
import { observingWindow } from "./observing-window";
import { applyHor, eqjToHorMatrix } from "./sky";

export type NamedStar = {
  hip: number;
  ra: number;
  dec: number;
  magnitude: number;
  name: string;
};

export const STAR_RESULT_LIMIT = 32;

export type PlannerInput = { utc: string; latitude: string; longitude: string; minAltitude: string; query: string };
const searchText = (value: string) => value.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ");

function parseInput(input: PlannerInput) {
  const date = new Date(input.utc + ":00Z");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.utc) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 16) !== input.utc || date.getUTCFullYear() < 1950 || date.getUTCFullYear() > 2050)
    throw new Error("Enter a valid UTC date and minute between 1950 and 2050.");
  const raw = [input.latitude, input.longitude, input.minAltitude];
  const [lat, lon, minimum] = raw.map(Number);
  if (raw.some((value) => !value.trim()) || ![lat, lon, minimum].every(Number.isFinite) ||
      Math.abs(lat) > 90 || Math.abs(lon) > 180 || minimum < 0 || minimum > 85)
    throw new Error("Check the latitude, longitude and minimum elevation ranges.");
  if (input.query.length > 48) throw new Error("Search for a star name using up to 48 characters.");
  return { date, lat, lon, minimum, query: searchText(input.query) };
}

export function planNamedStars(catalog: readonly NamedStar[], input: PlannerInput) {
  const { date, lat, lon, minimum, query } = parseInput(input);
  const observer = new Observer(lat, lon, 0);
  const eq = Equator(Body.Sun, date, observer, true, true);
  const solarAltitude = Horizon(date, observer, eq.ra, eq.dec).altitude;
  const matrix = eqjToHorMatrix(date, { lat, lon, heightM: 0, name: "Manual location" });
  const targets = catalog
    .filter((row) => !query || searchText(row.name).includes(query) ||
      `hip ${row.hip}` === query)
    .map((row) => ({ ...row, ...applyHor(matrix, row.ra, row.dec) }))
    .filter((row) => row.alt >= minimum)
    .sort((a, b) => a.magnitude - b.magnitude || b.alt - a.alt || a.hip - b.hip);
  return { date, minimum, solarAltitude, total: targets.length, entries: targets.slice(0, STAR_RESULT_LIMIT) };
}

/** Intersect a chosen target's geometric altitude with one UTC day of astronomical darkness. */
export function planNamedStarWindow(catalog: readonly NamedStar[], input: PlannerInput) {
  const { query } = parseInput(input);
  const candidates = catalog.filter((star) => query === searchText(star.name) || query === `hip ${star.hip}`);
  if (candidates.length !== 1)
    throw new Error("Enter one exact star name or HIP number to find its dark windows.");
  return planTargetWindow(candidates[0], input);
}

/** Resolve one starter-catalog object, with position defined even below the floor. */
export function planDeepSkyTarget(id: string, input: Omit<PlannerInput, "query">, utcDays = 1) {
  if (![1, 3, 7].includes(utcDays)) throw new Error("Choose a plan of 1, 3 or 7 UTC dates.");
  const target = deepSkyTargetById(id);
  if (!target) throw new Error("Choose a starter-catalog target.");
  const queryless = { ...input, query: "" };
  const { date, lat, lon, minimum } = parseInput(queryless);
  // Date groups are consecutive UTC days, never local calendar dates.
  const dayMs = 86_400_000;
  const firstDay = Date.parse(date.toISOString().slice(0, 10) + "T00:00:00Z");
  if (firstDay + (utcDays - 1) * dayMs >= Date.UTC(2051, 0, 1))
    throw new Error("The final UTC date must be in 2050 or earlier.");
  const nightPlan = Array.from({ length: utcDays }, (_, index) => {
    const utc = new Date(firstDay + index * dayMs).toISOString().slice(0, 16);
    const result = planTargetWindow(target, { ...queryless, utc });
    const qualifyingMs = result.windows.reduce((ms, { start, end }) => ms + (end.getTime() - start.getTime()), 0);
    return { ...result, qualifyingMs };
  });
  const observer = new Observer(lat, lon, 0);
  const eq = Equator(Body.Sun, date, observer, true, true);
  const solarAltitude = Horizon(date, observer, eq.ra, eq.dec).altitude;
  const matrix = eqjToHorMatrix(date, { lat, lon, heightM: 0, name: "Manual location" });
  return {
    target, date, minimum, solarAltitude,
    ...applyHor(matrix, target.ra, target.dec),
    dark: nightPlan[0], nightPlan,
  };
}

function planTargetWindow<T extends { ra: number; dec: number }>(target: T, input: PlannerInput) {
  const { date, lat, lon, minimum } = parseInput(input);
  const solar = observingWindow({ day: date.toISOString().slice(0, 10),
    latitude: String(lat), longitude: String(lon), darkness: "astronomical" });
  const location = { lat, lon, heightM: 0, name: "Manual location" };
  const step = 5 * 60_000;
  const windows: { start: Date; end: Date }[] = [];
  function high(ms: number) {
    const result = applyHor(eqjToHorMatrix(new Date(ms), location), target.ra, target.dec);
    if (!Number.isFinite(result.alt)) throw new Error("Star elevation could not be calculated.");
    return result.alt >= minimum;
  }
  function edge(left: number, right: number, leftHigh: boolean) {
    while (right - left > 1000) {
      const mid = Math.floor((left + right) / 2);
      if (high(mid) === leftHigh) left = mid;
      else right = mid;
    }
    return Math.floor((left + right) / 2);
  }

  // Sample only inside each dark interval, testing both interval endpoints.
  for (const window of solar.windows) {
    const end = window.end.getTime();
    let last = window.start.getTime();
    let lastHigh = high(last);
    let opened = lastHigh ? last : null;
    for (let probe = Math.min(last + step, end); last < end; probe = Math.min(last + step, end)) {
      const nextHigh = high(probe);
      if (nextHigh !== lastHigh) {
        const crossing = edge(last, probe, lastHigh);
        if (nextHigh) opened = crossing;
        else if (opened !== null) {
          if (opened < crossing) windows.push({ start: new Date(opened), end: new Date(crossing) });
          opened = null;
        }
      }
      last = probe;
      lastHigh = nextHigh;
    }
    if (opened !== null && opened < end) windows.push({ start: new Date(opened), end: window.end });
  }
  return { target, day: solar.start, threshold: solar.threshold, minimum, windows };
}
