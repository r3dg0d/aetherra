import { expect, it } from "vitest";
import { deepSkyCalendar } from "@/lib/astro/deep-sky-calendar";

const start = new Date("2024-12-31T23:50:04.570Z");
const end = new Date("2025-01-01T00:00:00.000Z");
const created = new Date("2024-12-01T01:02:03.000Z");

it("writes one tentative private UTC event with only catalog name and selected times", () => {
  const { filename, contents } = deepSkyCalendar({ targetId: "M42", start, end }, created);
  expect(filename).toBe("aetherra-predicted-deep-sky-m42-20241231T235004Z.ics");
  const lines = contents.split("\r\n");
  expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
  expect(lines.at(-1)).toBe("");
  const logical = contents.replace(/\r\n /g, "").split("\r\n");
  expect(logical.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(1);
  expect(logical).toEqual(expect.arrayContaining([
    "DTSTART:20241231T235004Z", "DTEND:20250101T000000Z", "DTSTAMP:20241201T010203Z",
    "SUMMARY:PREDICTED dark window: M42 - Orion Nebula",
    "UID:aetherra-deep-sky-M42-20241231T235004Z-20250101T000000Z@local.invalid",
    "CLASS:PRIVATE", "STATUS:TENTATIVE", "TRANSP:TRANSPARENT",
  ]));
  expect(contents).not.toMatch(/(?:LOCATION|GEO|URL|ATTENDEE|ORGANIZER|BEGIN:VALARM):/);
});

it("fails closed for unsupported targets, malformed dates and unrepresentable windows", () => {
  const event = { targetId: "M42", start, end };
  expect(() => deepSkyCalendar({ ...event, targetId: "M42\nBEGIN:VEVENT" }, created)).toThrow(/catalog/);
  expect(() => deepSkyCalendar({ ...event, start: new Date(NaN) }, created)).toThrow(/Invalid UTC/);
  expect(() => deepSkyCalendar({ ...event, end: start }, created)).toThrow(/Invalid UTC/);
  expect(() => deepSkyCalendar({ ...event, end: new Date("2025-01-01T00:00:10Z") }, created)).toThrow(/Invalid UTC/);
  expect(() => deepSkyCalendar({ ...event, end: new Date(start.getTime() + 20) }, created)).toThrow(/calendar precision/);
  expect(() => deepSkyCalendar(event, new Date(NaN))).toThrow(/Invalid UTC/);
});
