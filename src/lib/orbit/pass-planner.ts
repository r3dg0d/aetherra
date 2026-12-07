import { bodyState } from "@/lib/astro/sky";
import { estimatedSatelliteLighting } from "./pass-lighting";
import { epochOf, positionAt, predictPasses, satrecFromTle } from "./sgp4";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const AGE_CAUTION_DAYS = 3;
const MAX_EPOCH_DISTANCE_DAYS = 7;
export const PLANNER_HOURS = 48;

function checksum(line: string) {
  let sum = 0;
  for (const c of line) {
    if (c === "-") sum++;
    else if (c >= "0" && c <= "9") sum += Number(c);
  }
  return String(sum % 10);
}

// Illustrative values, not an actual element set issued for ISS.
const sampleWithoutChecksums = [
  "1 25544U 98067A   24001.50000000  .00016717  00000-0  30035-3 0  999",
  "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.5005739643216",
] as const;
const sampleLines = sampleWithoutChecksums.map((line) => line + checksum(line));
export const ISS_TEACHING_TLE = ["ISS-like classroom example (synthetic)", ...sampleLines].join("\n");
export const TEACHING_START = "2024-01-01T12:00";

export function parsePlannerTle(text: string) {
  if (text.length > 512) throw new Error("Paste one TLE pair, optionally preceded by a short name.");
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length !== 2 && lines.length !== 3)
    throw new Error("Paste exactly two TLE lines, optionally preceded by a name.");
  const [line1, line2] = lines.slice(-2);
  if (!/^1 [0-9 ]{5}[UCS] [0-9A-Z ]{8} \d{5}\.\d{8} [ +\-]\.\d{8} [ +\-]\d{5}[+\-]\d [ +\-]\d{5}[+\-]\d \d [0-9 ]{4}\d$/.test(line1) ||
      !/^2 [0-9 ]{5} [0-9 ]{3}\.\d{4} [0-9 ]{3}\.\d{4} \d{7} [0-9 ]{3}\.\d{4} [0-9 ]{3}\.\d{4} [0-9 ]{2}\.\d{8}[0-9 ]{5}\d$/.test(line2))
    throw new Error("Both TLE lines must use the standard fixed-width format with a numeric catalog ID.");
  if (checksum(line1.slice(0, -1)) !== line1.at(-1) || checksum(line2.slice(0, -1)) !== line2.at(-1))
    throw new Error("TLE checksum failed. Copy both original lines without editing the numbers or spacing.");
  const id = Number(line1.slice(2, 7));
  if (!id || id !== Number(line2.slice(2, 7)))
    throw new Error("The two TLE lines must refer to the same catalog ID.");

  const epochYear = Number(line1.slice(18, 20));
  const fullYear = epochYear < 57 ? 2000 + epochYear : 1900 + epochYear;
  const epochDay = Number(line1.slice(20, 32));
  const lastDay = (Date.UTC(fullYear + 1, 0, 1) - Date.UTC(fullYear, 0, 1)) / DAY_MS;
  const angles = [line2.slice(17, 25), line2.slice(34, 42), line2.slice(43, 51)].map(Number);
  const inclination = Number(line2.slice(8, 16)), meanMotion = Number(line2.slice(52, 63));
  if (epochDay < 1 || epochDay >= lastDay + 1 || inclination > 180 ||
      angles.some((angle) => angle >= 360) || meanMotion <= 0 || meanMotion > 20)
    throw new Error("TLE contains an out-of-range epoch, angle, or mean motion.");

  const rec = satrecFromTle(line1, line2);
  const epoch = epochOf(rec);
  const position = positionAt(rec, epoch);
  if (!position || !Number.isFinite(position.altKm))
    throw new Error("SGP4 could not propagate this element set at its epoch.");
  return { id, name: lines.length === 3 ? lines[0].slice(0, 96) : `NORAD ${id}`, rec, epoch, sample: line1 === sampleLines[0] && line2 === sampleLines[1] };
}

export function parsePlannerUtc(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Enter a UTC start date and time.");
  const date = new Date(value + ":00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 16) !== value)
    throw new Error("Enter a valid UTC start date and time.");
  return date;
}

/** Minute-resolution starting values that keep the complete window in range. */
export function plannerStartRange(epoch: Date) {
  const t = epoch.getTime();
  const tolerance = MAX_EPOCH_DISTANCE_DAYS * DAY_MS;
  const future = t + tolerance - PLANNER_HOURS * 3_600_000;
  return {
    atEpoch: new Date(Math.floor(t / MINUTE_MS) * MINUTE_MS),
    earliest: new Date(Math.ceil((t - tolerance) / MINUTE_MS) * MINUTE_MS),
    latest: new Date(Math.floor(future / MINUTE_MS) * MINUTE_MS),
  };
}

/** Age refers to the requested prediction window, never to wall-clock time. */
export function plannerWindow(epoch: Date, start: Date) {
  const end = new Date(start.getTime() + PLANNER_HOURS * 3_600_000);
  const from = start.getTime() - epoch.getTime();
  const to = end.getTime() - epoch.getTime();
  const farthestDays = Math.max(Math.abs(from), Math.abs(to)) / DAY_MS;
  const direction = to <= 0 ? "before" : from >= 0 ? "after" : "straddles";
  const age = farthestDays > MAX_EPOCH_DISTANCE_DAYS ? "outside" : farthestDays > AGE_CAUTION_DAYS ? "caution" : "near";
  return { end, direction, age, farthestDays } as const;
}

function coordinate(value: string, min: number, max: number, label: string) {
  const parsed = Number(value);
  if (!value.trim() || !Number.isFinite(parsed) || parsed < min || parsed > max)
    throw new Error(`${label} must be between ${min} and ${max}.`);
  return parsed;
}

export function planPasses(input: { elements: string; startUtc: string; latitude: string; longitude: string; observingFloor?: string }) {
  const { id, name, rec, epoch, sample } = parsePlannerTle(input.elements);
  const start = parsePlannerUtc(input.startUtc);
  const window = plannerWindow(epoch, start);
  const { end } = window;
  if (window.age === "outside")
    throw new Error("The entire 48-hour window must be within seven days of the TLE epoch. Choose a date near the epoch or use elements closer to the requested date.");
  const observingFloor = coordinate(input.observingFloor ?? "0", 0, 60, "Minimum observing elevation");
  const minimumPeak = Math.max(10, observingFloor);
  const observer = {
    lat: coordinate(input.latitude, -90, 90, "Latitude"),
    lon: coordinate(input.longitude, -180, 180, "Longitude"),
    heightM: 0,
    name: "Manual coordinates",
  };
  if (!positionAt(rec, start) || !positionAt(rec, end))
    throw new Error("SGP4 cannot propagate this element set across the requested window.");
  const passes = predictPasses(rec, observer, start, PLANNER_HOURS, minimumPeak, (date) => bodyState("Sun", date, observer).altDeg, observingFloor)
    .map((pass) => ({ ...pass, satelliteLighting: estimatedSatelliteLighting(rec, pass.culmination) }));
  return { id, name, epoch, start, end, sample, passes, window, observingFloor, minimumPeak };
}
