import { calendarFile, calendarText, calendarUtc } from "../calendar-ical";
import { deepSkyTargetById } from "./deep-sky";

type WindowSpec = { targetId: string; start: Date; end: Date };

/** Create one tentative local event for a selected, already calculated window. */
export function deepSkyCalendar({ targetId, start, end }: WindowSpec, createdAt = new Date()) {
  const target = deepSkyTargetById(targetId);
  if (!target) throw new Error("Choose a starter-catalog target.");
  if (![start, end, createdAt].every((date) => Number.isFinite(date.getTime())) ||
    start.getTime() >= end.getTime() ||
    start.getTime() < Date.UTC(1950, 0, 1) || end.getTime() > Date.UTC(2051, 0, 1) ||
    end.getTime() > Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 1)) {
    throw new Error("Invalid UTC dark window.");
  }
  const from = calendarUtc(start);
  const to = calendarUtc(end);
  if (from === to) throw new Error("This window is too short for calendar precision.");
  const summary = `PREDICTED dark window: ${target.id} - ${target.name}`;
  const description = [
    "Approximate, catalog-based observing window, not an observation or a visibility guarantee.",
    "Computed from geometric target elevation and modeled astronomical darkness.",
    "Terrain, weather, refraction, moonlight and light pollution are not accounted for.",
    "Observer coordinates are omitted. Event times can still reveal observing plans.",
  ].join("\n");
  const lines = [
    "BEGIN:VEVENT", `UID:aetherra-deep-sky-${target.id}-${from}-${to}@local.invalid`,
    `DTSTAMP:${calendarUtc(createdAt)}`, `DTSTART:${from}`, `DTEND:${to}`,
    `SUMMARY:${calendarText(summary)}`, `DESCRIPTION:${calendarText(description)}`,
    "STATUS:TENTATIVE", "CLASS:PRIVATE", "TRANSP:TRANSPARENT", "END:VEVENT",
  ];
  return {
    filename: `aetherra-predicted-deep-sky-${target.id.toLowerCase()}-${from}.ics`,
    contents: calendarFile("Offline Deep Sky Planner", [lines]),
  };
}
