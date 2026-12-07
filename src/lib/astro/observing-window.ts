import { Body, Equator, Horizon, Observer, SearchAltitude } from "astronomy-engine";

const DAY_MS = 86_400_000;
export const DARKNESS = { civil: -6, nautical: -12, astronomical: -18 } as const;
export type Darkness = keyof typeof DARKNESS;

export function observingWindow(input: { day: string; latitude: string; longitude: string; darkness: string }) {
  const start = new Date(input.day + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day) || !Number.isFinite(start.getTime()) ||
      !start.toISOString().startsWith(input.day + "T") || start.getUTCFullYear() < 1900 || start.getUTCFullYear() > 2100)
    throw new Error("Enter a valid UTC date between 1900 and 2100.");
  const coordinates = [input.latitude, input.longitude];
  const [lat, lon] = coordinates.map(Number);
  if (coordinates.some((value) => !value.trim()) || !Number.isFinite(lat) || !Number.isFinite(lon) ||
      Math.abs(lat) > 90 || Math.abs(lon) > 180)
    throw new Error("Enter a latitude from −90° to 90° and longitude from −180° to 180°.");
  if (!Object.hasOwn(DARKNESS, input.darkness)) throw new Error("Choose a twilight threshold.");
  const threshold = DARKNESS[input.darkness as Darkness];
  const observer = new Observer(lat, lon, 0);
  const startMs = start.getTime();
  const endMs = startMs + DAY_MS;
  const edges = [startMs, endMs];

  // Both directions are necessary because a UTC day may begin during darkness.
  for (const direction of [1, -1]) {
    let after = startMs;
    for (let count = 0; count < 5; count++) {
      const next = SearchAltitude(Body.Sun, observer, direction, new Date(after), (endMs - after) / DAY_MS, threshold);
      if (!next || next.date.getTime() >= endMs) break;
      const when = next.date.getTime();
      if (!Number.isFinite(when) || when < after || count === 4) throw new Error("Twilight crossing search was inconclusive for this date.");
      if (when > startMs) edges.push(when);
      // Astronomy Engine resolves SearchAltitude to within about one second.
      after = when + 1_000;
      if (after >= endMs) break;
    }
  }
  edges.sort((a, b) => a - b);

  function isDark(ms: number) {
    const date = new Date(ms);
    const eq = Equator(Body.Sun, date, observer, true, true);
    const altitude = Horizon(date, observer, eq.ra, eq.dec).altitude;
    if (!Number.isFinite(altitude)) throw new Error("Solar altitude could not be calculated.");
    return altitude < threshold;
  }

  const windows: { start: Date; end: Date }[] = [];
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1], b = edges[i];
    if (a === b) continue;
    const dark = isDark(a + (b - a) / 2);
    // Cross-check bounded samples away from refined edges. Near a grazing
    // crossing an unexpectedly mixed interval is safer to label unresolved.
    const samples = Math.ceil((b - a) / (15 * 60_000));
    for (let n = 0; n < samples; n++) {
      if (isDark(a + (b - a) * (n + 0.5) / samples) !== dark)
        throw new Error("Twilight clearance was inconclusive near the chosen threshold.");
    }
    if (!dark) continue;
    const previous = windows.at(-1);
    if (previous?.end.getTime() === a) previous.end = new Date(b);
    else windows.push({ start: new Date(a), end: new Date(b) });
  }
  const darkMinutes = windows.reduce((sum, window) => sum + (window.end.getTime() - window.start.getTime()) / 60_000, 0);
  return { start, end: new Date(endMs), threshold, windows, darkMinutes };
}
