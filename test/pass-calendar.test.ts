import { expect, it } from "vitest";
import { MAX_CALENDAR_PASSES, passCalendar, selectedPassCalendar } from "@/lib/orbit/pass-calendar";

const pass = {
  rise: new Date("2026-12-03T08:01:02.775Z"),
  culmination: new Date("2026-12-03T08:04:00.321Z"),
  set: new Date("2026-12-03T08:08:19.975Z"),
  maxElevationDeg: 31.25,
  riseAzDeg: 220,
  setAzDeg: 44,
  visible: true,
};
const epoch = new Date("2026-12-02T03:22:18Z");
const stamp = new Date("2026-12-03T07:45:01Z");
const event = { pass, noradId: 25544, epoch, windowStart: new Date("2026-12-03T00:00:00Z"), simulated: false };
const unfold = (contents: string) => contents.replace(/\r\n /g, "");

it("exports a folded UTC calendar event with uncertainty and without observer inputs", () => {
  // Unexpected extra fields are omitted too; they never participate in the
  // identifier, filename, description, or any other exported property.
  const privateFields = { ...event, latitude: 51.4769, longitude: -88.7654, name: "Private name", elements: "private TLE text" };
  const { filename, contents } = passCalendar(privateFields, stamp);
  const cal = unfold(contents);
  expect(filename).toBe("aetherra-predicted-pass-25544-20261203T080102Z.ics");
  expect(cal).toContain("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n");
  expect(cal).toContain("UID:aetherra-predicted-25544-20261203T080102Z-20261203T080819Z@local.invalid");
  expect(cal).toContain("DTSTAMP:20261203T074501Z\r\nDTSTART:20261203T080102Z\r\nDTEND:20261203T080819Z\r\n");
  expect(cal).toContain("SUMMARY:PREDICTED satellite pass (NORAD 25544)");
  expect(cal).toContain("Element epoch: 2026-12-02T03:22:18.000Z.");
  expect(cal).toContain("Visibility is not guaranteed.");
  expect(cal).toContain("STATUS:TENTATIVE\r\nCLASS:PRIVATE\r\nTRANSP:TRANSPARENT");
  expect(cal).not.toMatch(/51\.4769|-88\.7654|Private name|private TLE text|\r\n(?:LOCATION|GEO|ATTENDEE|ORGANIZER|URL):|VALARM/);
  expect(contents.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
  expect(contents.endsWith("END:VCALENDAR\r\n")).toBe(true);
});

it("distinguishes a synthetic pass already in progress from a real horizon rise", () => {
  const { filename, contents } = passCalendar({ ...event, simulated: true, windowStart: pass.rise }, stamp);
  const cal = unfold(contents);
  expect(filename).toContain("simulated");
  expect(cal).toContain("SUMMARY:SIMULATED teaching pass");
  expect(cal).toContain("not an actual or current ISS pass");
  expect(cal).toContain("already above the horizon when this window opened");
});

it("exports selected passes in time order with the same identifiers and no private inputs", () => {
  const later = Object.fromEntries(Object.entries(pass).map(([key, value]) =>
    [key, value instanceof Date ? new Date(value.getTime() + 3_600_000) : value],
  )) as typeof pass;
  const context = { ...event, latitude: 51.4769, longitude: -88.7654, elements: "private TLE text" };
  const { filename, contents } = selectedPassCalendar(context, [later, pass], stamp);
  const cal = unfold(contents);
  const uidLines = (text: string) => unfold(text).match(/^UID:.*$/gm);
  expect(filename).toBe("aetherra-predicted-selected-passes-25544-20261203T080102Z.ics");
  expect(cal.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(cal.match(/END:VEVENT/g)).toHaveLength(2);
  expect(uidLines(contents)).toEqual([
    ...uidLines(passCalendar(event, stamp).contents)!,
    ...uidLines(passCalendar({ ...event, pass: later }, stamp).contents)!,
  ]);
  expect(cal.match(/CLASS:PRIVATE/g)).toHaveLength(2);
  expect(cal.match(/STATUS:TENTATIVE/g)).toHaveLength(2);
  expect(cal).not.toMatch(/51\.4769|-88\.7654|private TLE text|\r\n(?:LOCATION|GEO|ATTENDEE|ORGANIZER|URL):|VALARM/);
  expect(contents.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
});

it("rejects empty, oversized, duplicate and sub-second unrepresentable selections", () => {
  expect(() => selectedPassCalendar(event, [], stamp)).toThrow(/select between/i);
  expect(() => selectedPassCalendar(event, Array(MAX_CALENDAR_PASSES + 1).fill(pass), stamp)).toThrow(/select between/i);
  expect(() => selectedPassCalendar(event, [pass, pass], stamp)).toThrow(/duplicate/i);
  const subsecond = { ...pass, set: new Date(pass.rise.getTime() + 1) };
  expect(() => selectedPassCalendar(event, [subsecond], stamp)).toThrow(/precision/i);
});
