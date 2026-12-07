import { calendarFile, calendarText as encodeText, calendarUtc as encodeUtc } from "../calendar-ical";
import type { Pass } from "./sgp4";

type PassContext = {
  noradId: number;
  epoch: Date;
  windowStart: Date;
  simulated: boolean;
  observingFloor?: number;
};

type PassEvent = PassContext & { pass: Pass };

const calendarContents = (events: string[][]) => calendarFile("Offline Pass Planner", events);

export const MAX_CALENDAR_PASSES = 12;

function passEvent({ pass, noradId, epoch, windowStart, simulated, observingFloor = 0 }: PassEvent, createdAt: Date) {
  if (!Number.isSafeInteger(noradId) || noradId < 1 || noradId > 99999)
    throw new Error("Expected a numeric NORAD catalog ID");
  if (pass.rise.getTime() >= pass.set.getTime()) throw new Error("Invalid pass time range");

  if (!Number.isFinite(observingFloor) || observingFloor < 0 || observingFloor > 60)
    throw new Error("Invalid observing floor");

  const start = encodeUtc(pass.rise);
  const end = encodeUtc(pass.set);
  if (start === end) throw new Error("Pass cannot be represented at calendar precision");
  const kind = simulated ? "simulated" : "predicted";
  const headline = simulated ? "SIMULATED teaching pass" : "PREDICTED satellite pass";
  const summary = `${headline} (NORAD ${noradId})`;
  const details = [
    simulated ? "Synthetic example, not an actual or current ISS pass." : "SGP4 estimate from supplied elements, not an observation.",
    `Element epoch: ${epoch.toISOString()}.`,
    observingFloor === 0 ? "Observing floor: the 0 deg geometric horizon." : `Observing floor: ${observingFloor} deg elevation (not geometric rise and set).`,
    pass.rise.getTime() === windowStart.getTime()
      ? (observingFloor === 0 ? "The satellite was already above the horizon when this window opened." : "The satellite was already above the observing floor when this window opened.")
      : "Event start and end are estimated crossings of the observing floor.",
    `Sampled peak: ${pass.culmination.toISOString()}, ${pass.maxElevationDeg.toFixed(1)} deg elevation.`,
    "Times can change as elements age. Terrain, weather and changes in lighting during the pass are not accounted for. Visibility is not guaranteed.",
    "Observer coordinates and TLE text are omitted. Event timing can still reveal your observing plans.",
  ].join("\n");
  const floorSuffix = observingFloor === 0 ? "" : `-floor-${observingFloor}`;
  const uid = `aetherra-${kind}-${noradId}-${start}-${end}${floorSuffix}@local.invalid`;
  const lines = [
    "BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${encodeUtc(createdAt)}`,
    `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${encodeText(summary)}`, `DESCRIPTION:${encodeText(details)}`,
    "STATUS:TENTATIVE", "CLASS:PRIVATE", "TRANSP:TRANSPARENT", "END:VEVENT",
  ];
  return { filename: `aetherra-${kind}-pass-${noradId}-${start}${floorSuffix}.ics`, uid, lines };
}

/** Local, privacy-minimized RFC 5545 VEVENT. Does not accept observer or TLE text. */
export function passCalendar(event: PassEvent, createdAt = new Date()) {
  const { filename, lines } = passEvent(event, createdAt);
  return { filename, contents: calendarContents([lines]) };
}

/** Package explicitly selected passes of one calculation, without changing their UIDs. */
export function selectedPassCalendar(context: PassContext, passes: readonly Pass[], createdAt = new Date()) {
  if (passes.length < 1 || passes.length > MAX_CALENDAR_PASSES)
    throw new Error(`Select between 1 and ${MAX_CALENDAR_PASSES} passes`);

  const ordered = [...passes].sort((a, b) => a.rise.getTime() - b.rise.getTime());
  const events = ordered.map((pass) => passEvent({ ...context, pass }, createdAt));
  if (new Set(events.map(({ uid }) => uid)).size !== events.length)
    throw new Error("The calendar selection contains a duplicate pass");

  const kind = context.simulated ? "simulated" : "predicted";
  return {
    filename: `aetherra-${kind}-selected-passes-${context.noradId}-${encodeUtc(ordered[0].rise)}.ics`,
    contents: calendarContents(events.map(({ lines }) => lines)),
  };
}
