import "server-only";
import { fetchJson } from "../core/http";
import { cached } from "../core/cache";
import { registerProvider } from "../core/registry";
import type { ProviderMetadata } from "../core/types";

export const OPENSKY_META: ProviderMetadata = registerProvider({
  id: "opensky",
  name: "OpenSky Network state vectors",
  operator: "The OpenSky Network",
  homepage: "https://opensky-network.org/",
  license: "Non-commercial research/education use; see OpenSky terms",
  termsUrl: "https://opensky-network.org/about/terms-of-use",
  attribution: "Flight data: The OpenSky Network, https://opensky-network.org",
  dataClass: "DELAYED",
  expectedRefreshSeconds: 15,
  requiresCredentials: false,
  envVars: ["OPENSKY_CLIENT_ID", "OPENSKY_CLIENT_SECRET"],
  rateLimit: "Anonymous: 400 credits/day, 10 s resolution; authenticated: 4000+ credits/day",
});

export interface Aircraft {
  icao24: string; callsign: string | null; originCountry: string; timePosition: number; lastContact: number;
  lon: number; lat: number; baroAltitude: number | null; onGround: boolean; velocity: number | null; trueTrack: number | null;
  verticalRate: number | null; geoAltitude: number | null; squawk: string | null; category: number | null;
}

export type FlightBounds = { lamin: number; lomin: number; lamax: number; lomax: number };

export function roundFlightBounds({ lamin, lomin, lamax, lomax }: FlightBounds): FlightBounds {
  return { lamin: Math.floor(lamin), lomin: Math.floor(lomin), lamax: Math.ceil(lamax), lomax: Math.ceil(lomax) };
}

export function containsFlight(bounds: FlightBounds, lat: number, lon: number): boolean {
  return lat >= bounds.lamin && lat <= bounds.lamax && lon >= bounds.lomin && lon <= bounds.lomax;
}

const numberOrNull = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;

function readAircraft(row: unknown, time: number): Aircraft | null {
  if (!Array.isArray(row)) return null;
  const [icao24, callsign, country, timePosition, contact, longitude, latitude, baro, onGround, speed,
    track, climb, , altitude, squawk, , , category] = row as unknown[];
  const lat = numberOrNull(latitude), lon = numberOrNull(longitude);
  const fix = numberOrNull(timePosition), lastContact = numberOrNull(contact);
  if (typeof icao24 !== "string" || !/^[0-9a-f]{6}$/i.test(icao24) ||
      typeof onGround !== "boolean" || lat === null || Math.abs(lat) > 90 ||
      lon === null || Math.abs(lon) > 180 || fix === null || !Number.isInteger(fix) || fix <= 0 || fix > time ||
      lastContact === null || !Number.isInteger(lastContact) || lastContact < fix) return null;
  const velocity = numberOrNull(speed), heading = numberOrNull(track);
  return {
    icao24: icao24.toLowerCase(), callsign: typeof callsign === "string" ? callsign.trim() || null : null,
    originCountry: typeof country === "string" ? country : "", timePosition: fix, lastContact, lon, lat,
    baroAltitude: numberOrNull(baro), onGround, velocity: velocity !== null && velocity >= 0 ? velocity : null,
    trueTrack: heading !== null && heading >= 0 && heading <= 360 ? heading : null,
    verticalRate: numberOrNull(climb), geoAltitude: numberOrNull(altitude),
    squawk: typeof squawk === "string" ? squawk : null, category: numberOrNull(category),
  };
}

function readSnapshot(payload: unknown) {
  if (payload === null || typeof payload !== "object" || !("time" in payload) || !("states" in payload))
    throw new Error("OpenSky returned an invalid snapshot");
  const { time, states } = payload;
  if (typeof time !== "number" || !Number.isInteger(time) || time <= 0 ||
      time > Date.now() / 1000 + 10 || (states !== null && !Array.isArray(states)))
    throw new Error("OpenSky returned an invalid snapshot");
  const aircraft = (states ?? []).map((row: unknown) => readAircraft(row, time)).filter((a) => a !== null);
  return { time, states: aircraft };
}

const g = globalThis as unknown as { __openskyToken?: { token: string; exp: number } };

async function token(): Promise<string | null> {
  const id = process.env.OPENSKY_CLIENT_ID, secret = process.env.OPENSKY_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (g.__openskyToken && g.__openskyToken.exp > Date.now() + 30_000) return g.__openskyToken.token;
  const res = await fetch("https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
  });
  if (!res.ok) throw new Error(`OpenSky OAuth ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  g.__openskyToken = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return j.access_token;
}

export function authMode() {
  return process.env.OPENSKY_CLIENT_ID && process.env.OPENSKY_CLIENT_SECRET ? "oauth" : "anonymous";
}

/** Bounding box is rounded to 1° to share cache entries; anonymous requests are cached for 15 s. */
export async function getStates(b: FlightBounds) {
  const key = `opensky:${b.lamin},${b.lomin},${b.lamax},${b.lomax}`;
  return cached(key, authMode() === "oauth" ? 6_000 : 15_000, async () => {
    const t = await token();
    const url = `https://opensky-network.org/api/states/all?lamin=${b.lamin}&lomin=${b.lomin}&lamax=${b.lamax}&lomax=${b.lomax}&extended=1`;
    return fetchJson(url, {
      provider: OPENSKY_META.id, headers: t ? { Authorization: `Bearer ${t}` } : {}, retries: 0, timeoutMs: 20000,
      rateLimitDelayHeader: "X-Rate-Limit-Retry-After-Seconds",
    }, readSnapshot);
  });
}
