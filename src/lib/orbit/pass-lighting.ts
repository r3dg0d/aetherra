import * as astronomy from "astronomy-engine";
import { EARTH_RADIUS_KM, raDecToUnit } from "@/lib/astro/coords";
import { gastDeg } from "@/lib/astro/sky";
import { positionAt, type SatRec } from "./sgp4";

type Vector = readonly [number, number, number];
export type SatelliteLighting = "sunlit" | "earth-shadow" | "partial" | "unknown";

// Nominal solar radius (km). Earth is the same mean-radius sphere used here
// for geometric screening, not an ellipsoidal or atmospheric shadow.
const SUN_RADIUS_KM = 695700;

/** Classify apparent Sun/Earth disk overlap as seen from the satellite. */
export function solarDiskOverlap(satellite: Vector, sun: Vector): SatelliteLighting {
  const earthFromSat = satellite.map((v) => -v);
  const sunFromSat = sun.map((v, i) => v - satellite[i]);
  const earthDistance = Math.hypot(...earthFromSat);
  const sunDistance = Math.hypot(...sunFromSat);

  if (!Number.isFinite(earthDistance) || !Number.isFinite(sunDistance) ||
      earthDistance <= EARTH_RADIUS_KM || sunDistance <= SUN_RADIUS_KM) return "unknown";

  const [ex, ey, ez] = earthFromSat.map((v) => v / earthDistance);
  const [sx, sy, sz] = sunFromSat.map((v) => v / sunDistance);
  const dot = ex * sx + ey * sy + ez * sz;
  const crossLength = Math.hypot(ey * sz - ez * sy, ez * sx - ex * sz, ex * sy - ey * sx);
  const separation = Math.atan2(crossLength, dot);
  const earthAngle = Math.asin(EARTH_RADIUS_KM / earthDistance);
  const sunAngle = Math.asin(SUN_RADIUS_KM / sunDistance);

  if (separation >= earthAngle + sunAngle) return "sunlit";
  if (earthAngle >= separation + sunAngle) return "earth-shadow";
  return "partial";
}

/** Geocentric apparent Sun vector rotated into Earth-fixed axes, in km. */
export function sunEarthFixed(date: Date): [number, number, number] {
  const eqj = astronomy.GeoVector(astronomy.Body.Sun, date, true);
  const eqd = astronomy.RotateVector(astronomy.Rotation_EQJ_EQD(date), eqj);
  const equatorial = astronomy.EquatorFromVector(eqd);
  const unit = raDecToUnit(equatorial.ra * 15 - gastDeg(date), equatorial.dec);
  const distance = equatorial.dist * astronomy.KM_PER_AU;
  return [unit[0] * distance, unit[1] * distance, unit[2] * distance];
}

export function estimatedSatelliteLighting(rec: SatRec, date: Date): SatelliteLighting {
  const position = positionAt(rec, date);
  return position ? solarDiskOverlap(position.ecf, sunEarthFixed(date)) : "unknown";
}

export function isViewingCandidate(observerDark: boolean | null, satelliteLighting: SatelliteLighting): boolean {
  return observerDark === true && satelliteLighting === "sunlit";
}
